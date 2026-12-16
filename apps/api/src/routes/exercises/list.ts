import type { FastifyInstance } from 'fastify'
import { listExercisesQuerySchema } from '../../schemas/exercise-schema.js'
import * as exerciseService from '../../services/exercise-service.js'

export default async function listExercisesRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const { includeArchived } = listExercisesQuerySchema.parse(req.query)
    const exercises = await exerciseService.list(fastify, req.user.sub, includeArchived)
    return reply.send({ data: exercises, error: null })
  })
}
