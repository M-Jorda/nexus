import type { FastifyInstance } from 'fastify'
import { listDailyActivityQuerySchema, putDailyActivitySchema } from '../../schemas/activity-schema.js'
import * as energyService from '../../services/energy-service.js'

export default async function activityRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.put('/daily', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = putDailyActivitySchema.parse(req.body)
    const saved = await energyService.putDailyActivity(fastify, req.user.sub, body)
    return reply.send({ data: saved, error: null })
  })

  fastify.get('/daily', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const { days, from, to } = listDailyActivityQuerySchema.parse(req.query)
    const rows = await energyService.listDailyActivity(fastify, req.user.sub, days, from && to ? { from, to } : undefined)
    return reply.send({ data: rows, error: null })
  })
}
