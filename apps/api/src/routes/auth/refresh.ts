import type { FastifyInstance } from 'fastify'
import { NexusError } from '../../lib/nexus-error.js'
import * as authService from '../../services/auth-service.js'
import { refreshBodySchema } from '../../schemas/auth-schema.js'
import { isMobileClient } from '../../lib/client-type.js'
import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_OPTIONS } from './refresh-cookie.js'

export default async function refreshRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/refresh', async (req, reply) => {
    // Web sends no body and relies on the httpOnly cookie; mobile has no
    // cookie jar and sends the token it read from SecureStore in the body.
    // The cookie takes priority when both happen to be present.
    const body = refreshBodySchema.parse(req.body ?? {})
    const currentToken = req.cookies[REFRESH_COOKIE_NAME] ?? body.refreshToken
    if (!currentToken) {
      throw new NexusError('TOKEN_INVALID', 401, 'No refresh token cookie or body field present')
    }

    const { accessToken, refreshToken } = await authService.refresh(fastify, currentToken)

    reply.setCookie(REFRESH_COOKIE_NAME, refreshToken, REFRESH_COOKIE_OPTIONS)
    // The rotated refreshToken is only included in the JSON body for mobile
    // clients, so they can overwrite their SecureStore value — web relies
    // solely on the httpOnly cookie. See lib/client-type.ts.
    const data = isMobileClient(req) ? { accessToken, refreshToken } : { accessToken }
    return reply.send({ data, error: null })
  })
}
