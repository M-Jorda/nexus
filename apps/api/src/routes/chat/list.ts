import type { FastifyInstance } from 'fastify'
import * as chatService from '../../services/chat-service.js'

export default async function listChatQueriesRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const items = await chatService.list(fastify, req.user.sub)
    return reply.send({ data: items, error: null })
  })
}
