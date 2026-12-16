import type { FastifyInstance } from 'fastify'
import { loginSchema } from '../../schemas/auth-schema.js'
import * as authService from '../../services/auth-service.js'
import { isMobileClient } from '../../lib/client-type.js'
import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_OPTIONS } from './refresh-cookie.js'

export default async function loginRoute(fastify: FastifyInstance): Promise<void> {
  // architecture.md's stricter auth-route bucket (10 req/min) — scoped to
  // this specific route rather than the whole /auth prefix, since login is
  // the actual brute-force target; refresh/logout/2FA-setup don't need the
  // tighter limit and blanket-applying it there would rate-limit normal
  // silent-refresh traffic for no security benefit.
  fastify.post('/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = loginSchema.parse(req.body)
    const result = await authService.login(fastify, body.email, body.password)

    if ('requiresTOTP' in result) {
      // No session yet — do not set the refresh cookie
      return reply.send({ data: { requiresTOTP: true, challengeToken: result.challengeToken }, error: null })
    }

    reply.setCookie(REFRESH_COOKIE_NAME, result.refreshToken, REFRESH_COOKIE_OPTIONS)
    // The raw refreshToken is only included in the JSON body for mobile
    // clients (no cookie jar, must persist it explicitly to SecureStore).
    // Web relies solely on the httpOnly cookie — see lib/client-type.ts.
    const data = isMobileClient(req)
      ? { accessToken: result.accessToken, refreshToken: result.refreshToken, user: result.user }
      : { accessToken: result.accessToken, user: result.user }
    return reply.send({ data, error: null })
  })
}
