import type { FastifyInstance } from 'fastify'
import { savePlaceSchema } from '../../schemas/memoire-schema.js'
import * as placeService from '../../services/place-service.js'

// Epic 17 — /api/v1/places
export default async function placeRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/', auth, async (req, reply) => {
    return reply.send({ data: await placeService.list(fastify, req.user.sub), error: null })
  })

  fastify.get<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    return reply.send({
      data: await placeService.get(fastify, req.user.sub, req.params.id),
      error: null,
    })
  })

  fastify.post('/', auth, async (req, reply) => {
    const body = savePlaceSchema.parse(req.body)
    return reply.send({ data: await placeService.create(fastify, req.user.sub, body), error: null })
  })

  fastify.put<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    const body = savePlaceSchema.parse(req.body)
    return reply.send({
      data: await placeService.update(fastify, req.user.sub, req.params.id, body),
      error: null,
    })
  })

  fastify.delete<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    await placeService.remove(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { deleted: true }, error: null })
  })
}
