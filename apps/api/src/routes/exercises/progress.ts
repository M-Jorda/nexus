import type { FastifyInstance } from 'fastify'
import * as exerciseService from '../../services/exercise-service.js'

export default async function exerciseProgressRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Params: { id: string } }>(
    '/:id/progress',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const progress = await exerciseService.getProgress(fastify, req.user.sub, req.params.id)
      return reply.send({ data: progress, error: null })
    },
  )
}
