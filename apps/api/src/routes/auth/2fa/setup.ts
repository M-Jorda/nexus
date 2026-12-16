import type { FastifyInstance } from 'fastify'
import * as authService from '../../../services/auth-service.js'

export default async function setupTotpRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/setup', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const { qrCodeUrl, secret } = await authService.setupTotp(fastify, req.user.sub)
    return reply.send({ data: { qrCodeUrl, secret }, error: null })
  })
}
