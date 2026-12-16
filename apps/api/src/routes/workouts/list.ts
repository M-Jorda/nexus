import type { FastifyInstance } from 'fastify'
import * as workoutService from '../../services/workout-service.js'

export default async function listWorkoutsRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const workouts = await workoutService.list(fastify, req.user.sub)
    return reply.send({ data: workouts, error: null })
  })
}
