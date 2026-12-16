import type { FastifyInstance } from 'fastify'
import logWeightRoute from './log.js'
import getWeightLogsRoute from './logs.js'
import deleteWeightLogRoute from './delete.js'
import updateWeightLogRoute from './update.js'
import weightPhotosRoutes from './photos.js'

export default async function weightRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(logWeightRoute)
  await fastify.register(getWeightLogsRoute)
  await fastify.register(deleteWeightLogRoute)
  await fastify.register(updateWeightLogRoute)
  await fastify.register(weightPhotosRoutes)
}
