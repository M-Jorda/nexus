import type { FastifyInstance } from 'fastify'
import { listCardsQuerySchema, saveCardSchema } from '../../schemas/memoire-schema.js'
import * as cardService from '../../services/card-service.js'
import * as revisionService from '../../services/revision-service.js'

// Epic 17 — /api/v1/cards (?kind=notion|stumble&context=school|work)
export default async function cardRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/', auth, async (req, reply) => {
    const filter = listCardsQuerySchema.parse(req.query)
    return reply.send({ data: await cardService.list(fastify, req.user.sub, filter), error: null })
  })

  fastify.get<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    return reply.send({
      data: await cardService.get(fastify, req.user.sub, req.params.id),
      error: null,
    })
  })

  fastify.post('/', auth, async (req, reply) => {
    const body = saveCardSchema.parse(req.body)
    return reply.send({ data: await cardService.create(fastify, req.user.sub, body), error: null })
  })

  fastify.put<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    const body = saveCardSchema.parse(req.body)
    return reply.send({
      data: await cardService.update(fastify, req.user.sub, req.params.id, body),
      error: null,
    })
  })

  // Story 18.2: "revue" on the à-revoir tile.
  fastify.post<{ Params: { id: string } }>('/:id/reviewed', auth, async (req, reply) => {
    return reply.send({
      data: await revisionService.markReviewed(fastify, req.user.sub, req.params.id),
      error: null,
    })
  })

  fastify.delete<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    await cardService.remove(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { deleted: true }, error: null })
  })
}
