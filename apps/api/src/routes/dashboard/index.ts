import type { FastifyInstance } from 'fastify'
import dashboardSummaryRoute from './summary.js'

export default async function dashboardRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(dashboardSummaryRoute)
}
