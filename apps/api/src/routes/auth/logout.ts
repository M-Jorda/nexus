import type { FastifyInstance } from 'fastify'
import * as authService from '../../services/auth-service.js'
import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_OPTIONS } from './refresh-cookie.js'

export default async function logoutRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/logout', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    await authService.logout(fastify, req.user.sub)

    reply.clearCookie(REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_OPTIONS.path })
    return reply.send({ data: { loggedOut: true }, error: null })
  })
}
