import type { FastifyInstance } from 'fastify'
import { createEventSchema } from '../../schemas/event-schema.js'
import * as eventService from '../../services/event-service.js'

export default async function createEventRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = createEventSchema.parse(req.body)
    const event = await eventService.create(fastify, req.user.sub, body)
    return reply.send({ data: event, error: null })
  })
}
