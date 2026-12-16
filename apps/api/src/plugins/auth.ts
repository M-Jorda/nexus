import fastifyJwt from '@fastify/jwt'
import fastifyCookie from '@fastify/cookie'
import fp from 'fastify-plugin'

export default fp(async (fastify) => {
  await fastify.register(fastifyCookie)

  await fastify.register(fastifyJwt, {
    secret: fastify.config.NEXUS_JWT_SECRET,
    sign: { expiresIn: '15m' },
  })

  await fastify.register(fastifyJwt, {
    secret: fastify.config.NEXUS_JWT_REFRESH_SECRET,
    namespace: 'refresh',
    sign: { expiresIn: '7d' },
  })

  fastify.decorate('authenticate', async (req, reply) => {
    try {
      await req.jwtVerify()
      // The TOTP challenge token (Story 1.3) is signed with this same access
      // secret/namespace but must never be usable as a real access token —
      // without this check it would pass jwtVerify() and grant full access.
      if (req.user.type !== 'access') {
        throw new Error('wrong token type')
      }
    } catch {
      reply.code(401).send({ data: null, error: { code: 'TOKEN_EXPIRED', statusCode: 401, message: 'Access token is missing or expired' } })
    }
  })
})
