import type { FastifyInstance } from 'fastify'
import { logHabitSchema } from '../../schemas/habit-schema.js'
import * as habitService from '../../services/habit-service.js'

export default async function logHabitRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post<{ Params: { id: string } }>(
    '/:id/log',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const body = logHabitSchema.parse(req.body)
      const habit = await habitService.logCompletion(fastify, req.user.sub, req.params.id, body)
      return reply.send({ data: habit, error: null })
    },
  )
}
