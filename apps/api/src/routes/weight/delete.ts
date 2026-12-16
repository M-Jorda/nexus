import type { FastifyInstance } from 'fastify'
import * as weightService from '../../services/weight-service.js'

export default async function deleteWeightLogRoute(fastify: FastifyInstance): Promise<void> {
  fastify.delete<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    await weightService.deleteLog(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { deleted: true }, error: null })
  })
}
