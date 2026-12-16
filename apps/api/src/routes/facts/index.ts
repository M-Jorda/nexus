import type { FastifyInstance } from 'fastify'
import {
  createFactSchema,
  listFactsQuerySchema,
  updateFactSchema,
} from '../../schemas/memoire-schema.js'
import * as factService from '../../services/fact-service.js'

// Epic 17 — /api/v1/facts (?personId= or ?placeId=)
export default async function factRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/', auth, async (req, reply) => {
    const subject = listFactsQuerySchema.parse(req.query)
    return reply.send({ data: await factService.list(fastify, req.user.sub, subject), error: null })
  })

  fastify.post('/', auth, async (req, reply) => {
    const body = createFactSchema.parse(req.body)
    return reply.send({ data: await factService.create(fastify, req.user.sub, body), error: null })
  })

  fastify.put<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    const { text } = updateFactSchema.parse(req.body)
    return reply.send({
      data: await factService.update(fastify, req.user.sub, req.params.id, text),
      error: null,
    })
  })

  fastify.delete<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    await factService.remove(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { deleted: true }, error: null })
  })
}
