import type { FastifyInstance } from 'fastify'
import { getLogsQuerySchema, getSummaryQuerySchema } from '../../schemas/nutrition-schema.js'
import * as nutritionService from '../../services/nutrition-service.js'

export default async function getNutritionLogsRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Querystring: { date: string } }>(
    '/logs',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const { date } = getLogsQuerySchema.parse(req.query)
      const logs = await nutritionService.getLogs(fastify, req.user.sub, date)
      return reply.send({ data: logs, error: null })
    },
  )

  // Mel, 2026-09-26: day totals over a range (the week strip).
  fastify.get('/summary', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const { from, to } = getSummaryQuerySchema.parse(req.query)
    return reply.send({
      data: await nutritionService.getSummary(fastify, req.user.sub, from, to),
      error: null,
    })
  })
}
