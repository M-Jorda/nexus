import type { FastifyInstance } from 'fastify'
import { updatePersonalInfoSchema } from '../../schemas/user-schema.js'
import * as userService from '../../services/user-service.js'

export default async function updatePersonalInfoRoute(fastify: FastifyInstance): Promise<void> {
  fastify.put('/me/personal-info', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = updatePersonalInfoSchema.parse(req.body)
    const profile = await userService.updatePersonalInfo(fastify, req.user.sub, body)
    return reply.send({ data: profile, error: null })
  })
}
