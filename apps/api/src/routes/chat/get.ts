import type { FastifyInstance } from 'fastify'
import * as chatService from '../../services/chat-service.js'

export default async function getChatQueryRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const chatQuery = await chatService.get(fastify, req.user.sub, req.params.id)
    return reply.send({ data: chatQuery, error: null })
  })
}
