import type { FastifyInstance } from 'fastify'
import { updateEventSchema } from '../../schemas/event-schema.js'
import * as eventService from '../../services/event-service.js'

export default async function updateEventRoute(fastify: FastifyInstance): Promise<void> {
  fastify.put<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = updateEventSchema.parse(req.body)
    const event = await eventService.update(fastify, req.user.sub, req.params.id, body)
    return reply.send({ data: event, error: null })
  })
}
