import type { FastifyInstance } from 'fastify'
import * as mentionService from '../../services/mention-service.js'

export default async function deleteMentionRoute(fastify: FastifyInstance): Promise<void> {
  fastify.delete<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    await mentionService.deleteMention(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { deleted: true }, error: null })
  })
}
