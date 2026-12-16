import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import * as journal from '../../services/journal-service.js'

// Mel, 2026-10-06 — the journal's AI (Claude on the PC only: without it,
// 503 CLAUDE_UNAVAILABLE and the phone keeps the theme's own questions).
const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const promptsBody = z.object({ date: dateKey })
const weekBody = z.object({ weekStart: dateKey })
const profileBody = z.object({ content: z.string().max(8000) })

export default async function journalRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }
  const prisma = () => fastify.prisma as unknown as PrismaClient

  fastify.post('/prompts', auth, async (req, reply) => {
    const { date } = promptsBody.parse(req.body)
    return reply.send({ data: await journal.journalPrompts(prisma(), req.user.sub, date), error: null })
  })

  fastify.get('/weeks', auth, async (req, reply) => {
    const weeks = await fastify.prisma.journalWeek.findMany({
      where: { userId: req.user.sub },
      orderBy: { weekStart: 'desc' },
      take: 12,
    })
    return reply.send({
      data: weeks.map((week) => ({ weekStart: week.weekStart.toISOString().slice(0, 10), summary: week.summary })),
      error: null,
    })
  })

  // The Sunday summary; what Claude knows of Mel is brought up to date
  // after it, in the background.
  fastify.post('/weeks', auth, async (req, reply) => {
    const { weekStart } = weekBody.parse(req.body)
    const userId = req.user.sub
    const summary = await journal.summarizeWeek(prisma(), userId, weekStart)
    void journal.refreshProfile(prisma(), userId).catch((err: unknown) => {
      console.warn(`journal: profile not refreshed — ${String(err)}`)
    })
    return reply.send({ data: { weekStart, summary }, error: null })
  })

  fastify.get('/profile', auth, async (req, reply) => {
    const profile = await fastify.prisma.journalProfile.findUnique({ where: { userId: req.user.sub } })
    return reply.send({
      data: profile ? { content: profile.content, updatedAt: profile.updatedAt.toISOString() } : null,
      error: null,
    })
  })

  // Mel corrects it: Claude keeps the corrections next time.
  fastify.put('/profile', auth, async (req, reply) => {
    const { content } = profileBody.parse(req.body)
    const userId = req.user.sub
    const profile = await fastify.prisma.journalProfile.upsert({
      where: { userId },
      create: { userId, content },
      update: { content },
    })
    return reply.send({ data: { content: profile.content, updatedAt: profile.updatedAt.toISOString() }, error: null })
  })

  fastify.post('/profile/refresh', auth, async (req, reply) => {
    const content = await journal.refreshProfile(prisma(), req.user.sub)
    return reply.send({ data: { content }, error: null })
  })
}
