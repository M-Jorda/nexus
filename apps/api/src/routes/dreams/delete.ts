import type { FastifyInstance } from 'fastify'
import * as dreamService from '../../services/dream-service.js'

export default async function deleteDreamRoute(fastify: FastifyInstance): Promise<void> {
  fastify.delete<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    await dreamService.deleteDream(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { deleted: true }, error: null })
  })
}
