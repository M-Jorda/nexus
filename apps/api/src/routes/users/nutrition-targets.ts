import type { FastifyInstance } from 'fastify'
import { updateNutritionTargetsSchema } from '../../schemas/user-schema.js'
import * as userService from '../../services/user-service.js'

export default async function updateNutritionTargetsRoute(fastify: FastifyInstance): Promise<void> {
  fastify.put('/me/nutrition-targets', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = updateNutritionTargetsSchema.parse(req.body)
    const profile = await userService.updateNutritionTargets(fastify, req.user.sub, body)
    return reply.send({ data: profile, error: null })
  })
}
