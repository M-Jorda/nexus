import type { FastifyInstance } from 'fastify'
import * as dreamService from '../../services/dream-service.js'

export default async function getDreamRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const dream = await dreamService.get(fastify, req.user.sub, req.params.id)
    return reply.send({ data: dream, error: null })
  })
}
