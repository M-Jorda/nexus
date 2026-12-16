import type { FastifyInstance } from 'fastify'
import * as habitService from '../../services/habit-service.js'

// Backs the 90-day heatmap (Stories 5.3/5.5) — kept separate from GET /:id so
// the common case (habit list / check-in) never pays for fetching logs.
export default async function getHabitLogsRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Params: { id: string } }>(
    '/:id/logs',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const logs = await habitService.getLogs(fastify, req.user.sub, req.params.id)
      return reply.send({ data: logs, error: null })
    },
  )
}
