import type { FastifyInstance } from 'fastify'
import { registerSchema } from '../../schemas/auth-schema.js'
import * as authService from '../../services/auth-service.js'
import { isMobileClient } from '../../lib/client-type.js'
import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_OPTIONS } from './refresh-cookie.js'

// Mel, 2026-11-04 (NEXUS Alpha) — « Créer un compte » with an invitation code,
// answered as /login (the strict bucket: codes must not be guessed).
export default async function registerRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post(
    '/register',
    { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const body = registerSchema.parse(req.body)
      const result = await authService.register(fastify, body)
      reply.setCookie(REFRESH_COOKIE_NAME, result.refreshToken, REFRESH_COOKIE_OPTIONS)
      const data = isMobileClient(req)
        ? { accessToken: result.accessToken, refreshToken: result.refreshToken, user: result.user }
        : { accessToken: result.accessToken, user: result.user }
      return reply.code(201).send({ data, error: null })
    },
  )
}
