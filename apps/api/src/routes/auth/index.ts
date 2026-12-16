import type { FastifyInstance } from 'fastify'
import loginRoute from './login.js'
import registerRoute from './register.js'
import refreshRoute from './refresh.js'
import logoutRoute from './logout.js'
import totpRoutes from './2fa/index.js'

export default async function authRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(loginRoute)
  await fastify.register(registerRoute)
  await fastify.register(refreshRoute)
  await fastify.register(logoutRoute)
  await fastify.register(totpRoutes, { prefix: '/2fa' })
}
