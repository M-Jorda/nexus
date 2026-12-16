import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

// Gemini stands in by role: the writer, the translator, the examiner.
const SUFFIX = randomUUID().slice(0, 8)
const KEY = `job queue ${SUFFIX}`
const generateJson = vi.fn(async (prompt: string, system: string) => {
  if (system.includes('translator')) {
    const english = JSON.parse(prompt.slice(prompt.indexOf('{'))) as {
      title: string
      body: string
      questions: Array<{ question: string; choices?: string[]; expected?: string }>
    }
    return {
      title: `FR ${english.title}`,
      summary: 'Une file de travaux traitée plus tard.',
      body: english.body.replace('A queue', 'Une file'),
      questions: english.questions.map((q) => ({ ...q, question: `FR ${q.question}` })),
    }
  }
  if (system.includes('examiner')) {
    const answers = JSON.parse(prompt.slice(prompt.indexOf('['))) as Array<{ id: string; answer: string }>
    return {
      grades: answers.map((a) => ({ id: a.id, correct: a.answer.includes('retry'), feedback: 'Because retries.' })),
    }
  }
  return {
    title: 'Why the phone never waits',
    summary: 'A list of work done later by a worker.',
    body: `A queue [[job queue|${KEY}]] and a [[ghost|not defined]] term.\n\n${'word '.repeat(760)}`,
    terms: [
      { key: KEY.toUpperCase(), en: 'job queue', fr: "file d'attente", es: 'cola de trabajos', definitionEn: 'A list of work.', definitionFr: 'Une liste de travail.' },
      { key: `worker ${SUFFIX}`, en: 'worker', fr: 'worker', es: 'trabajador', definitionEn: 'Runs jobs.', definitionFr: 'Exécute les jobs.' },
      { key: `retry ${SUFFIX}`, en: 'retry', fr: 'nouvel essai', es: 'reintento', definitionEn: 'Again.', definitionFr: 'Encore.' },
    ],
    questions: [
      { type: 'choice', question: 'Q1', choices: ['a', 'b', 'c', 'd'], answerIndex: 2 },
      { type: 'choice', question: 'Q2', choices: ['a', 'b', 'c', 'd'], answerIndex: 0 },
      { type: 'open', question: 'Why a queue?', expected: 'So work can retry later.' },
    ],
    // Not lines of the excerpts: shown as an example, never as NEXUS code.
    code: {
      file: '',
      language: 'TypeScript',
      steps: [{ code: 'await queue.add(job)', en: 'Adds the job.', fr: 'Ajoute le job.' }],
    },
  }
})
vi.mock('../../../src/services/ai/llm-chat-service.js', () => ({ generateJson, generateChatCompletion: vi.fn() }))

describe('evening tech lesson and Sunday quiz (integration, real Postgres)', () => {
  let app: FastifyInstance
  let learning: typeof import('../../../src/services/tech-learning-service.js')
  let userId: string
  let otherId: string
  let token: string
  let otherToken: string

  async function call(method: 'GET' | 'POST', url: string, payload?: unknown, t = token) {
    const res = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { authorization: `Bearer ${t}` },
      ...(payload !== undefined && { payload: payload as object }),
    })
    return { status: res.statusCode, body: res.json() }
  }

  // Paris evenings of the week of Monday 21 September 2026.
  const at = (day: string) => new Date(`${day}T18:30:00Z`)

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    learning = await import('../../../src/services/tech-learning-service.js')
    app = buildApp()
    await app.ready()
    userId = (await app.prisma.user.create({ data: { email: `test-learn-${randomUUID()}@example.com`, passwordHash: 'x' } })).id
    otherId = (await app.prisma.user.create({ data: { email: `test-learn-o-${randomUUID()}@example.com`, passwordHash: 'x' } })).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
  })

  afterAll(async () => {
    for (const id of [userId, otherId]) {
      await app.prisma.techQuiz.deleteMany({ where: scopedTo(id) })
      await app.prisma.techLesson.deleteMany({ where: scopedTo(id) })
      await app.prisma.techConceptProgress.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.deleteMany({ where: { id } })
    }
    // The glossary has no owner: only this run's terms.
    await app.prisma.techTerm.deleteMany({ where: { key: { endsWith: SUFFIX } } })
    await app.close()
  })

  let firstLessonId: string

  it('writes the first concept of the syllabus, in English and French, with its glossary', async () => {
    const prisma = app.prisma as never
    // Two lessons a day (Mel, 2026-10-02), no third.
    expect(await learning.prepareLesson(prisma, at('2026-09-21'), userId)).toBe('created')
    expect(await learning.prepareLesson(prisma, at('2026-09-21'), userId)).toBe('created')
    expect(await learning.prepareLesson(prisma, at('2026-09-21'), userId)).toBe('exists')

    // The first one not finished is shown.
    const today = await learning.today(app, userId, at('2026-09-21'))
    expect(today.isToday).toBe(true)
    expect(today.remainingToday).toBe(0)
    const lesson = today.lesson!
    firstLessonId = lesson.id
    expect(lesson).toMatchObject({ conceptId: 'monorepo-pnpm', level: 1, readingMinutes: 4, readAt: null })
    expect(lesson.fr.title).toBe('FR Why the phone never waits')
    // Keys lower-cased; an undefined term keeps its text, loses its link.
    expect(lesson.en.body).toContain(`[[job queue|${KEY}]]`)
    expect(lesson.en.body).toContain('a ghost term')
    expect(lesson.fr.body).toContain('Une file')
    expect(lesson.terms.map((term) => term.key).sort()).toEqual([KEY, `retry ${SUFFIX}`, `worker ${SUFFIX}`].sort())
    expect(lesson.terms.find((term) => term.key === KEY)).toMatchObject({ es: 'cola de trabajos' })

    // Finished (tagged), the day's second one comes up.
    await app.prisma.techLesson.update({ where: { id: firstLessonId }, data: { familiarity: 'some' } })
    const next = (await learning.today(app, userId, at('2026-09-21'))).lesson!
    expect(next.id).not.toBe(firstLessonId)
    expect(next.conceptId).not.toBe('monorepo-pnpm')
    await app.prisma.techLesson.update({ where: { id: firstLessonId }, data: { familiarity: null } })
  })

  it('reads a lesson into "learning", and the next day teaches the next concept', async () => {
    expect((await call('POST', `/learning/lessons/${firstLessonId}/read`)).status).toBe(200)
    expect((await call('POST', `/learning/lessons/${firstLessonId}/read`, undefined, otherToken)).status).toBe(404)
    const progress = await app.prisma.techConceptProgress.findUnique({
      where: { userId_conceptId: { userId, conceptId: 'monorepo-pnpm' } },
    })
    expect(progress).toMatchObject({ stage: 'learning', level: 1 })

    expect(await learning.prepareLesson(app.prisma as never, at('2026-09-22'), userId)).toBe('created')
    const second = (await learning.today(app, userId, at('2026-09-22'))).lesson!
    expect(second.conceptId).toBe('rest-api-fastify')
    expect((await call('GET', '/learning/lessons')).body.data).toHaveLength(3)
  })

  let quizId: string

  it("builds Sunday's quiz from the read lessons, never sending the answers", async () => {
    expect(await learning.prepareWeeklyQuiz(app.prisma as never, at('2026-09-27'), userId)).toBe('created')
    expect(await learning.prepareWeeklyQuiz(app.prisma as never, at('2026-09-27'), userId)).toBe('exists')
    const quiz = (await call('GET', '/learning/quiz')).body.data
    quizId = quiz.id
    // Only the read lesson: one choice, one open question.
    expect(quiz.questions.map((q: { type: string }) => q.type)).toEqual(['choice', 'open'])
    expect(JSON.stringify(quiz)).not.toMatch(/answerIndex|expected/)
    expect(quiz.questions[0].fr.question).toBe('FR Q1')
  })

  it('grades choices here and open answers by Gemini, then validates the concept', async () => {
    const quiz = (await call('GET', '/learning/quiz')).body.data
    const [choice, open] = quiz.questions
    const res = await call('POST', `/learning/quiz/${quizId}/answers`, {
      answers: [
        { questionId: choice.id, lang: 'en', choiceIndex: 2 },
        { questionId: open.id, lang: 'fr', text: 'Pour pouvoir faire un retry plus tard.' },
      ],
    })
    expect(res.status).toBe(200)
    expect(res.body.data.results).toEqual([
      expect.objectContaining({ questionId: choice.id, correct: true, answer: 'c' }),
      expect.objectContaining({ questionId: open.id, correct: true, lang: 'fr', feedback: 'Because retries.' }),
    ])
    expect((await call('POST', `/learning/quiz/${quizId}/answers`, { answers: [] })).status).toBe(409)
    const progress = await app.prisma.techConceptProgress.findUnique({
      where: { userId_conceptId: { userId, conceptId: 'monorepo-pnpm' } },
    })
    expect(progress).toMatchObject({ stage: 'validated', passes: 1 })
    // Graded today (the route's clock): back in 75 days.
    const { addDays, parisDate } = await import('../../../src/lib/day-keys.js')
    expect(progress!.nextReviewAt!.toISOString().slice(0, 10)).toBe(addDays(parisDate(new Date()), 75))
  })

  it('sends a missed concept back to learning and asks it again next Sunday', async () => {
    await call('POST', `/learning/lessons/${(await learning.today(app, userId, at('2026-09-22'))).lesson!.id}/read`)
    // The week of the 28th: nothing read yet, but last week's miss comes back.
    await app.prisma.techConceptProgress.update({
      where: { userId_conceptId: { userId, conceptId: 'rest-api-fastify' } },
      data: { fails: 1 },
    })
    expect(await learning.prepareWeeklyQuiz(app.prisma as never, at('2026-10-04'), userId)).toBe('created')
    const quiz = (await call('GET', '/learning/quiz')).body.data
    expect(quiz.questions.every((q: { conceptId: string }) => q.conceptId === 'rest-api-fastify')).toBe(true)
    const [choice, open] = quiz.questions
    await call('POST', `/learning/quiz/${quiz.id}/answers`, {
      answers: [
        { questionId: choice.id, lang: 'en', choiceIndex: 1 },
        { questionId: open.id, lang: 'en', text: 'No idea.' },
      ],
    })
    expect(
      await app.prisma.techConceptProgress.findUnique({ where: { userId_conceptId: { userId, conceptId: 'rest-api-fastify' } } }),
    ).toMatchObject({ stage: 'learning', fails: 2, nextReviewAt: null })
  })

  it('brings a due concept back one level deeper', async () => {
    await app.prisma.techConceptProgress.update({
      where: { userId_conceptId: { userId, conceptId: 'monorepo-pnpm' } },
      data: { nextReviewAt: new Date('2026-12-01T00:00:00Z') },
    })
    expect(await learning.pickConcept(app.prisma as never, userId, '2026-12-11')).toMatchObject({
      concept: { id: 'monorepo-pnpm' },
      level: 2,
    })
  })

  // Mel, 2026-10-05 — from 20:30 the next day's lessons are written too: out
  // of the lists until their day, but sent along for the phone to keep.
  it("writes the next day's lessons from the evening on, kept apart until their day", async () => {
    const prisma = app.prisma as never
    const aheadId = (
      await app.prisma.user.create({ data: { email: `test-learn-a-${randomUUID()}@example.com`, passwordHash: 'x' } })
    ).id
    try {
      // 19:00 then 21:00 in Paris (UTC+2).
      const afternoon = new Date('2026-09-21T17:00:00Z')
      const evening = new Date('2026-09-21T19:00:00Z')
      expect(await learning.prepareDayLessons(prisma, afternoon, aheadId)).toBe('2026-09-21: 2 created')
      expect(await learning.prepareDayLessons(prisma, evening, aheadId)).toBe(
        '2026-09-21: exists, 2026-09-22: 2 created',
      )

      const today = await learning.today(app, aheadId, evening)
      expect(today.lesson!.date).toBe('2026-09-21')
      expect(today.upcoming!.map((lesson) => lesson.date)).toEqual(['2026-09-22', '2026-09-22'])
      expect(today.lesson!.code).toEqual({
        file: null,
        language: 'TypeScript',
        steps: [{ code: 'await queue.add(job)', en: 'Adds the job.', fr: 'Ajoute le job.' }],
      })
      expect(await learning.listLessons(app, aheadId, evening)).toHaveLength(2)

      // Tonight's latest tagged known is still replaced: tomorrow's don't count.
      const latest = await app.prisma.techLesson.findFirstOrThrow({
        where: { userId: aheadId, date: new Date('2026-09-21T00:00:00Z') },
        orderBy: { createdAt: 'desc' },
      })
      await app.prisma.techLesson.update({ where: { id: latest.id }, data: { familiarity: 'known' } })
      expect(await learning.prepareLesson(prisma, evening, aheadId, latest.id)).toBe('created')
      expect(
        await app.prisma.techLesson.count({ where: { userId: aheadId, date: new Date('2026-09-21T00:00:00Z') } }),
      ).toBe(3)
    } finally {
      await app.prisma.techLesson.deleteMany({ where: scopedTo(aheadId) })
      await app.prisma.techConceptProgress.deleteMany({ where: scopedTo(aheadId) })
      await app.prisma.user.deleteMany({ where: { id: aheadId } })
    }
  })

  // Mel, 2026-10-05 — through the phone's sync: "known" with 1 right out of
  // 3 is recorded as "some", and no new concept is queued.
  it('records a "known" the QCM contradicts as "some", with no new concept', async () => {
    const lesson = await app.prisma.techLesson.create({
      data: { userId, conceptId: 'closures', level: 1, date: new Date('2026-09-29T00:00:00Z'), content: {} },
    })
    const operation = {
      idempotencyKey: randomUUID(),
      operationType: 'create',
      entityType: 'lesson_read',
      entityId: randomUUID(),
      payload: { lessonId: lesson.id, familiarity: 'known', eveningRight: 1, eveningTotal: 3 },
      clientTimestamp: new Date().toISOString(),
    }
    const res = await call('POST', '/sync', { operations: [operation] })
    expect(res.body.data.results[0].success).toBe(true)
    expect(await app.prisma.techLesson.findUniqueOrThrow({ where: { id: lesson.id } })).toMatchObject({
      familiarity: 'some',
    })
    expect(
      await app.prisma.techConceptProgress.findUniqueOrThrow({
        where: { userId_conceptId: { userId, conceptId: 'closures' } },
      }),
    ).toMatchObject({ stage: 'learning' })
    const { maintenanceQueue } = await import('../../../src/workers/queue-registry.js')
    expect(await maintenanceQueue.getJob(`learning-lesson-after-${lesson.id}`)).toBeUndefined()
  })
  // Mel, 2026-10-10 — « toutes les leçons sont désormais disponibles »: any
  // concept of the library, at once; not written twice while unread.
  it("writes the lesson of the concept Mel opens, whatever the syllabus' order", async () => {
    const prisma = app.prisma as never
    expect(await learning.prepareConceptLesson(prisma, otherId, 'validation-zod')).toBe('created')
    expect(await learning.prepareConceptLesson(prisma, otherId, 'validation-zod')).toBe('exists')
    expect(await learning.prepareConceptLesson(prisma, otherId, 'no-such-concept')).toBe('unknown_concept')
    const lessons = await app.prisma.techLesson.findMany({ where: { userId: otherId, conceptId: 'validation-zod' } })
    expect(lessons).toHaveLength(1)
    const res = await call('POST', '/learning/concepts/validation-zod/lesson', undefined, otherToken)
    expect(res.body.data).toEqual({ queued: true })
    expect((await call('POST', '/learning/concepts/bad%20id/lesson', undefined, otherToken)).status).toBe(400)
    const { maintenanceQueue } = await import('../../../src/workers/queue-registry.js')
    await (await maintenanceQueue.getJob(`learning-concept-${otherId}-validation-zod`))?.remove()
  })
})
