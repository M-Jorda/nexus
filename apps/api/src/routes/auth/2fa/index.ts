import type { FastifyInstance } from 'fastify'
import setupTotpRoute from './setup.js'
import verifyTotpRoute from './verify.js'
import disableTotpRoute from './disable.js'

export default async function totpRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(setupTotpRoute)
  await fastify.register(verifyTotpRoute)
  await fastify.register(disableTotpRoute)
}
