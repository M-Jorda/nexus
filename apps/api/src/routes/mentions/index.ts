import type { FastifyInstance } from 'fastify'
import createMentionRoute from './create.js'
import deleteMentionRoute from './delete.js'

export default async function mentionsRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(createMentionRoute)
  await fastify.register(deleteMentionRoute)
}
