import type { FastifyInstance } from 'fastify'
import getGraphNodesRoute from './nodes.js'

export default async function graphRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(getGraphNodesRoute)
}
