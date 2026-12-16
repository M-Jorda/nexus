import type { FastifyInstance } from 'fastify'
import searchQueryRoute from './query.js'

export default async function searchRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(searchQueryRoute)
}
