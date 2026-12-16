import type { FastifyInstance } from 'fastify'
import { updateExerciseSchema } from '../../schemas/exercise-schema.js'
import * as exerciseService from '../../services/exercise-service.js'

export default async function updateExerciseRoute(fastify: FastifyInstance): Promise<void> {
  fastify.put<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = updateExerciseSchema.parse(req.body)
    const exercise = await exerciseService.update(fastify, req.user.sub, req.params.id, body)
    return reply.send({ data: exercise, error: null })
  })
}
