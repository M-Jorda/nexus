import type { FastifyInstance } from 'fastify'
import { createMentionSchema } from '../../schemas/mention-schema.js'
import * as mentionService from '../../services/mention-service.js'

export default async function createMentionRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = createMentionSchema.parse(req.body)
    const mention = await mentionService.create(fastify, req.user.sub, body)
    return reply.send({ data: mention, error: null })
  })
}
