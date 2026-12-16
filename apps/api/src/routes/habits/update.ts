import type { FastifyInstance } from 'fastify'
import { updateHabitSchema } from '../../schemas/habit-schema.js'
import * as habitService from '../../services/habit-service.js'

export default async function updateHabitRoute(fastify: FastifyInstance): Promise<void> {
  fastify.put<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = updateHabitSchema.parse(req.body)
    const habit = await habitService.update(fastify, req.user.sub, req.params.id, body)
    return reply.send({ data: habit, error: null })
  })
}
