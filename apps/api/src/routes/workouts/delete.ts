import type { FastifyInstance } from 'fastify'
import * as workoutService from '../../services/workout-service.js'

export default async function deleteWorkoutRoute(fastify: FastifyInstance): Promise<void> {
  fastify.delete<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    await workoutService.deleteWorkout(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { deleted: true }, error: null })
  })
}
