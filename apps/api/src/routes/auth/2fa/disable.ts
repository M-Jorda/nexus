import type { FastifyInstance } from 'fastify'
import * as authService from '../../../services/auth-service.js'

export default async function disableTotpRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/disable', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    await authService.disableTotp(fastify, req.user.sub)
    return reply.send({ data: { enabled: false }, error: null })
  })
}
