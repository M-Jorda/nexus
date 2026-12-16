import type { FastifyInstance } from 'fastify'
import * as weightService from '../../services/weight-service.js'

export default async function getWeightLogsRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get('/logs', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const logs = await weightService.getLogs(fastify, req.user.sub)
    return reply.send({ data: logs, error: null })
  })
}
