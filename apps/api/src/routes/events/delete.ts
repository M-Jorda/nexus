import type { FastifyInstance } from 'fastify'
import * as eventService from '../../services/event-service.js'

export default async function deleteEventRoute(fastify: FastifyInstance): Promise<void> {
  fastify.delete<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    await eventService.deleteEvent(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { deleted: true }, error: null })
  })
}
