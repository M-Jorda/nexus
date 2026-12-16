import type { FastifyInstance } from 'fastify'
import * as habitService from '../../services/habit-service.js'

export default async function listHabitsRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const habits = await habitService.list(fastify, req.user.sub)
    return reply.send({ data: habits, error: null })
  })
}
