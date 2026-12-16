import type { FastifyInstance } from 'fastify'
import { dashboardSummaryQuerySchema } from '../../schemas/dashboard-schema.js'
import * as dashboardService from '../../services/dashboard-service.js'

export default async function dashboardSummaryRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Querystring: { date?: string } }>(
    '/summary',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const { date } = dashboardSummaryQuerySchema.parse(req.query)
      const summary = await dashboardService.getSummary(fastify, req.user.sub, date)
      return reply.send({ data: summary, error: null })
    },
  )
}
