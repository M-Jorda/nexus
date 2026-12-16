import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { NexusError } from '../../lib/nexus-error.js'
import { firstUserId } from '../../lib/day-keys.js'

// Mel, 2026-11-05 — « fais les tickets sur le serveur »: « Bug et retour »
// lands here instead of the phone's share sheet (which, cancelled, lost the
// ticket without a word). Sent signed in or not (the screen opens from the
// login too); read by the owner's account only (the first one: Mel's).

const bodySchema = z.object({
  kind: z.enum(['bug', 'idea', 'other']),
  message: z.string().trim().min(1).max(5_000),
  info: z.string().max(500).nullish(),
})

// The signed-in account, or null without a token. A token that no longer
// verifies (expired) is refused (401): the phone refreshes it and sends again,
// so the ticket keeps who sent it.
async function signedInUser(req: FastifyRequest): Promise<string | null> {
  if (!req.headers.authorization) return null
  try {
    await req.jwtVerify()
  } catch {
    throw new NexusError('TOKEN_EXPIRED', 401, 'Access token is missing or expired')
  }
  return req.user.type === 'access' ? req.user.sub : null
}

async function assertOwner(fastify: FastifyInstance, userId: string): Promise<void> {
  if ((await firstUserId(fastify.prisma)) !== userId) {
    throw new NexusError('NOT_OWNER', 403, 'Only the owner reads the feedback')
  }
}

export default async function feedbackRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.post(
    '/',
    { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const body = bodySchema.parse(req.body)
      const ticket = await fastify.prisma.feedback.create({
        data: {
          userId: await signedInUser(req),
          kind: body.kind,
          message: body.message,
          info: body.info ?? null,
        },
        select: { id: true },
      })
      return reply.code(201).send({ data: ticket, error: null })
    },
  )

  fastify.get('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    await assertOwner(fastify, req.user.sub)
    const tickets = await fastify.prisma.feedback.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        kind: true,
        message: true,
        info: true,
        createdAt: true,
        readAt: true,
        user: { select: { email: true, personalInfo: true } },
      },
    })
    const data = tickets.map(({ user, ...ticket }) => ({
      ...ticket,
      email: user?.email ?? null,
      firstName: (user?.personalInfo as { firstName?: unknown } | null)?.firstName ?? null,
    }))
    return reply.send({ data, error: null })
  })

  // All read: the owner opened the list.
  fastify.post('/read', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    await assertOwner(fastify, req.user.sub)
    const { count } = await fastify.prisma.feedback.updateMany({
      where: { readAt: null },
      data: { readAt: new Date() },
    })
    return reply.send({ data: { read: count }, error: null })
  })
}
