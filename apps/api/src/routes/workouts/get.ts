import type { FastifyInstance } from 'fastify'
import * as workoutService from '../../services/workout-service.js'

export default async function getWorkoutRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const workout = await workoutService.get(fastify, req.user.sub, req.params.id)
    return reply.send({ data: workout, error: null })
  })
}
