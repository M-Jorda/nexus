import type { FastifyInstance } from 'fastify'
import { updateWorkoutSchema } from '../../schemas/workout-schema.js'
import * as workoutService from '../../services/workout-service.js'

export default async function updateWorkoutRoute(fastify: FastifyInstance): Promise<void> {
  fastify.put<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = updateWorkoutSchema.parse(req.body)
    const workout = await workoutService.update(fastify, req.user.sub, req.params.id, body)
    return reply.send({ data: workout, error: null })
  })
}
