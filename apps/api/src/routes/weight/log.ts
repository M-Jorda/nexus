import type { FastifyInstance } from 'fastify'
import { logWeightSchema } from '../../schemas/weight-schema.js'
import * as weightService from '../../services/weight-service.js'

export default async function logWeightRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/log', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = logWeightSchema.parse(req.body)
    const weightLog = await weightService.log(fastify, req.user.sub, body)
    return reply.send({ data: weightLog, error: null })
  })
}
