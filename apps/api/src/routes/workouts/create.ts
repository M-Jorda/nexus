import type { FastifyInstance } from 'fastify'
import { createWorkoutSchema } from '../../schemas/workout-schema.js'
import * as workoutService from '../../services/workout-service.js'

export default async function createWorkoutRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = createWorkoutSchema.parse(req.body)
    const workout = await workoutService.create(fastify, req.user.sub, body)
    return reply.send({ data: workout, error: null })
  })
}
