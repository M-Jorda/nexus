import type { FastifyInstance } from 'fastify'
import { createHabitSchema } from '../../schemas/habit-schema.js'
import * as habitService from '../../services/habit-service.js'

export default async function createHabitRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = createHabitSchema.parse(req.body)
    const habit = await habitService.create(fastify, req.user.sub, body)
    return reply.send({ data: habit, error: null })
  })
}
