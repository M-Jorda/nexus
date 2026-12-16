import type { FastifyInstance } from 'fastify'
import * as habitService from '../../services/habit-service.js'

export default async function getHabitRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const habit = await habitService.get(fastify, req.user.sub, req.params.id)
    return reply.send({ data: habit, error: null })
  })
}
