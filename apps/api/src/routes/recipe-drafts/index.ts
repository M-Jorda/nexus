import type { FastifyInstance } from 'fastify'
import { saveRecipeSchema } from '../../schemas/recipe-schema.js'
import * as draftService from '../../services/recipe-draft-service.js'

// Epic 18 — /api/v1/recipe-drafts
export default async function recipeDraftRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/', auth, async (req, reply) => {
    return reply.send({ data: await draftService.list(fastify, req.user.sub), error: null })
  })

  fastify.get<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    return reply.send({
      data: await draftService.get(fastify, req.user.sub, req.params.id),
      error: null,
    })
  })

  fastify.post<{ Params: { id: string } }>('/:id/save', auth, async (req, reply) => {
    const body = saveRecipeSchema.parse(req.body)
    return reply.send({
      data: await draftService.save(fastify, req.user.sub, req.params.id, body),
      error: null,
    })
  })

  fastify.delete<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    await draftService.remove(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { deleted: true }, error: null })
  })
}
