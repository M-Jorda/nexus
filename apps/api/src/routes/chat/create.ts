import type { FastifyInstance } from 'fastify'
import { createChatQuerySchema } from '../../schemas/chat-schema.js'
import * as chatService from '../../services/chat-service.js'

export default async function createChatQueryRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const input = createChatQuerySchema.parse(req.body)
    const chatQuery = await chatService.create(fastify, req.user.sub, input)
    return reply.status(202).send({ data: chatQuery, error: null })
  })
}
