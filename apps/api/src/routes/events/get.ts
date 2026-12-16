import type { FastifyInstance } from 'fastify'
import * as eventService from '../../services/event-service.js'

export default async function getEventRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const event = await eventService.get(fastify, req.user.sub, req.params.id)
    return reply.send({ data: event, error: null })
  })
}
