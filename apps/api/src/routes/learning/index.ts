import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import * as learning from '../../services/tech-learning-service.js'
import * as topics from '../../services/tech-topics-service.js'
import * as mastery from '../../services/tech-mastery-service.js'
import { maintenanceQueue } from '../../workers/queue-registry.js'
import { parisDate } from '../../lib/day-keys.js'

const idParams = z.object({ id: z.string().uuid() })
const conceptParams = z.object({ conceptId: z.string().regex(/^[\w.:-]{1,120}$/) })
const topicSchema = z.object({ title: z.string().trim().min(3).max(120) }).strict()
const askSchema = z.object({ question: z.string().trim().min(3).max(1_000), lang: z.enum(['en', 'fr']) }).strict()
const answersSchema = z
  .object({
    answers: z
      .array(
        z
          .object({
            questionId: z.string().uuid(),
            lang: z.enum(['en', 'fr']),
            choiceIndex: z.number().int().min(0).max(3).optional(),
            text: z.string().max(4_000).optional(),
          })
          .strict(),
      )
      .max(60),
  })
  .strict()

// Mel, 2026-09-28 — /api/v1/learning: the evening tech lesson and the Sunday
// quiz (services/tech-learning-service.ts).
export default async function learningRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/today', auth, async (req, reply) => {
    return reply.send({ data: await learning.today(fastify, req.user.sub), error: null })
  })

  // Writing a lesson takes Gemini 30–60 s: queued, never awaited by the phone.
  // One job per day, so tapping twice doesn't write two. A failed one is
  // cleared first: BullMQ silently ignores a jobId it still holds.
  fastify.post('/prepare', auth, async (req, reply) => {
    const jobId = `learning-lesson-${req.user.sub}-${parisDate(new Date())}`
    const previous = await maintenanceQueue.getJob(jobId)
    if (previous && (await previous.isFailed())) await previous.remove()
    await maintenanceQueue.add(
      'learning-lesson',
      { userId: req.user.sub },
      { jobId, attempts: 3, backoff: { type: 'fixed', delay: 5_000 }, removeOnComplete: true, removeOnFail: 50 },
    )
    return reply.send({ data: { queued: true }, error: null })
  })

  // Mel, 2026-10-10 — every concept's lesson on demand (30–60 s to write:
  // queued, one job per concept).
  fastify.post('/concepts/:conceptId/lesson', auth, async (req, reply) => {
    const { conceptId } = conceptParams.parse(req.params)
    // BullMQ refuses ':' in a custom id (a topic's concepts are 'YYYY-MM:slug').
    const jobId = `learning-concept-${req.user.sub}-${conceptId.replaceAll(':', '_')}`
    const previous = await maintenanceQueue.getJob(jobId)
    if (previous && ((await previous.isFailed()) || (await previous.isCompleted()))) await previous.remove()
    await maintenanceQueue.add(
      'learning-lesson',
      { userId: req.user.sub, conceptId },
      { jobId, attempts: 3, backoff: { type: 'fixed', delay: 5_000 }, removeOnComplete: true, removeOnFail: 50 },
    )
    return reply.send({ data: { queued: true }, error: null })
  })

  fastify.get('/lessons', auth, async (req, reply) => {
    return reply.send({ data: await learning.listLessons(fastify, req.user.sub), error: null })
  })

  fastify.get('/lessons/:id', auth, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const lesson = await learning.getLesson(fastify, req.user.sub, id)
    // Mel, 2026-10-10: a lesson older than its code is written again in the
    // background (read as it is meanwhile); one job per lesson.
    void refreshIfStale(id).catch((err) => req.log.warn({ err }, 'learning: refresh not queued'))
    return reply.send({ data: lesson, error: null })
  })

  async function refreshIfStale(id: string): Promise<void> {
    const row = await fastify.prisma.techLesson.findUnique({
      where: { id },
      select: { conceptId: true, createdAt: true, content: true },
    })
    if (!row || !(await learning.lessonIsStale(row))) return
    await maintenanceQueue.add(
      'learning-refresh',
      { lessonId: id },
      { jobId: `learning-refresh-${id}`, attempts: 2, removeOnComplete: true, removeOnFail: 50 },
    )
  }

  fastify.post('/lessons/:id/read', auth, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    await learning.markRead(fastify, req.user.sub, id)
    return reply.send({ data: { read: true }, error: null })
  })

  // Mel, 2026-09-28 — the Savoir tab.
  fastify.get('/library', auth, async (req, reply) => {
    return reply.send({ data: await topics.library(fastify, req.user.sub), error: null })
  })

  fastify.get('/glossary', auth, async (_req, reply) => {
    return reply.send({ data: await topics.glossary(fastify), error: null })
  })

  fastify.get('/topics', auth, async (req, reply) => {
    return reply.send({ data: await topics.listTopics(fastify, req.user.sub), error: null })
  })

  fastify.post('/topics', auth, async (req, reply) => {
    const { title } = topicSchema.parse(req.body)
    return reply.send({ data: await topics.createTopic(fastify, req.user.sub, title), error: null })
  })

  fastify.post('/ask', auth, async (req, reply) => {
    const { question, lang } = askSchema.parse(req.body)
    return reply.send({ data: await mastery.askNexus(question, lang), error: null })
  })

  fastify.post('/interview', auth, async (req, reply) => {
    return reply.send({ data: await mastery.startInterview(fastify, req.user.sub), error: null })
  })

  fastify.get('/coverage', auth, async (_req, reply) => {
    return reply.send({ data: await mastery.coverage(), error: null })
  })

  fastify.get('/quiz', auth, async (req, reply) => {
    return reply.send({ data: await learning.currentQuiz(fastify, req.user.sub), error: null })
  })

  fastify.post('/quiz/:id/answers', auth, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const { answers } = answersSchema.parse(req.body)
    return reply.send({ data: await learning.submitQuiz(fastify, req.user.sub, id, answers), error: null })
  })
}
