import type { FastifyInstance } from 'fastify'
import * as userService from '../../services/user-service.js'

export default async function getMeRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get('/me', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const profile = await userService.getMe(fastify, req.user.sub)
    return reply.send({ data: profile, error: null })
  })
}
