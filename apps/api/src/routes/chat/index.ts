import type { FastifyInstance } from 'fastify'
import createChatQueryRoute from './create.js'
import listChatQueriesRoute from './list.js'
import getChatQueryRoute from './get.js'

export default async function chatRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(createChatQueryRoute)
  await fastify.register(listChatQueriesRoute)
  await fastify.register(getChatQueryRoute)
}
