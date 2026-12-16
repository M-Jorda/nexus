import type { FastifyInstance } from 'fastify'
import { updateWeightLogSchema } from '../../schemas/weight-schema.js'
import * as weightService from '../../services/weight-service.js'

export default async function updateWeightLogRoute(fastify: FastifyInstance): Promise<void> {
  fastify.put<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = updateWeightLogSchema.parse(req.body)
    const weightLog = await weightService.updateLog(fastify, req.user.sub, req.params.id, body)
    return reply.send({ data: weightLog, error: null })
  })
}
