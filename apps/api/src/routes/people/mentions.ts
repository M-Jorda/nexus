import type { FastifyInstance } from 'fastify'
import * as mentionService from '../../services/mention-service.js'

export default async function getPersonMentionsRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Params: { id: string } }>(
    '/:id/mentions',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const mentions = await mentionService.listForPerson(fastify, req.user.sub, req.params.id)
      return reply.send({ data: mentions, error: null })
    },
  )
}
