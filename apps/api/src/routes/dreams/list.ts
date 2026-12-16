import type { FastifyInstance } from 'fastify'
import { listDreamsQuerySchema } from '../../schemas/dream-schema.js'
import * as dreamService from '../../services/dream-service.js'

export default async function listDreamsRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const query = listDreamsQuerySchema.parse(req.query)
    const { items, nextCursor } = await dreamService.list(fastify, req.user.sub, query)
    // Additive, not part of the `{ data, error }` envelope — see
    // routes/notes/list.ts's identical comment.
    if (nextCursor) {
      reply.header('X-Next-Cursor', nextCursor)
    }
    return reply.send({ data: items, error: null })
  })
}
