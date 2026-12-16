import type { FastifyInstance } from 'fastify'
import { verifyTotpSchema } from '../../../schemas/auth-schema.js'
import * as authService from '../../../services/auth-service.js'
import { isMobileClient } from '../../../lib/client-type.js'
import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_OPTIONS } from '../refresh-cookie.js'

export default async function verifyTotpRoute(fastify: FastifyInstance): Promise<void> {
  // No `fastify.authenticate` preHandler here: this route must also work in the
  // login-completion context (AC4), where no access token exists yet — only a
  // short-lived TOTP challenge token. See story Dev Notes "Dual-context
  // POST /api/v1/auth/2fa/verify" for why this can't be a normal preHandler.
  // Same stricter bucket as /auth/login (architecture.md) — this route is
  // where a 6-digit TOTP code gets brute-forced if anywhere, whether it's
  // completing a login or enabling 2FA on an already-authenticated session.
  fastify.post('/verify', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = verifyTotpSchema.parse(req.body)

    if (body.challengeToken) {
      // AC4: login completion
      const { accessToken, refreshToken, user } = await authService.verifyLoginTotp(
        fastify,
        body.code,
        body.challengeToken,
      )
      reply.setCookie(REFRESH_COOKIE_NAME, refreshToken, REFRESH_COOKIE_OPTIONS)
      // Same client-type-gated refreshToken exposure as login.ts/refresh.ts —
      // this branch is a login-completion path and must follow the same rule.
      const data = isMobileClient(req)
        ? { accessToken, refreshToken, user }
        : { accessToken, user }
      return reply.send({ data, error: null })
    }

    // AC2: enabling 2FA — must already be logged in with a real access token.
    // Delegate to the shared `authenticate` decorator (plugins/auth.ts) rather
    // than reimplementing its jwtVerify + type-check logic here, so this route
    // never silently drifts out of sync with future changes to that check.
    await fastify.authenticate(req, reply)
    if (reply.sent) return

    await authService.verifyTotp(fastify, req.user.sub, body.code)
    return reply.send({ data: { enabled: true }, error: null })
  })
}
