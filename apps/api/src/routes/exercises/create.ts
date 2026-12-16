import type { FastifyInstance } from 'fastify'
import { createExerciseSchema } from '../../schemas/exercise-schema.js'
import * as exerciseService from '../../services/exercise-service.js'

export default async function createExerciseRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = createExerciseSchema.parse(req.body)
    const exercise = await exerciseService.create(fastify, req.user.sub, body)
    return reply.send({ data: exercise, error: null })
  })
}
