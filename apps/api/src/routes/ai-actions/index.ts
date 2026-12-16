import type { FastifyInstance } from 'fastify'
import { listAiActionsQuerySchema } from '../../schemas/memoire-schema.js'
import * as aiActionService from '../../services/ai-action-service.js'

// Epic 17 (FR-42) — /api/v1/ai-actions: "Ce que l'IA a fait", with undo.
export default async function aiActionRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/', auth, async (req, reply) => {
    const { limit } = listAiActionsQuerySchema.parse(req.query)
    return reply.send({
      data: await aiActionService.list(fastify, req.user.sub, limit),
      error: null,
    })
  })

  fastify.post<{ Params: { id: string } }>('/:id/undo', auth, async (req, reply) => {
    return reply.send({
      data: await aiActionService.undo(fastify, req.user.sub, req.params.id),
      error: null,
    })
  })
}
