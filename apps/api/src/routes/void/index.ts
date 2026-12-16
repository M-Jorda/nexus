import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import * as voidService from '../../services/void-service.js'

const pruneSchema = z
  .object({
    type: z.enum(['socle', 'task']),
    id: z.string().uuid(),
    action: z.enum(['keep', 'archive', 'done', 'delete']),
  })
  .strict()

// Epic 25 — /api/v1/void (La Voie, le Vide)
export default async function voidRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/', auth, async (req, reply) => {
    return reply.send({ data: await voidService.getVoid(fastify, req.user.sub), error: null })
  })

  fastify.post('/prune', auth, async (req, reply) => {
    const body = pruneSchema.parse(req.body)
    await voidService.prune(fastify, req.user.sub, body)
    return reply.send({ data: { done: true }, error: null })
  })
}
