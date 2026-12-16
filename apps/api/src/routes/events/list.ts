import type { FastifyInstance } from 'fastify'
import { listEventsQuerySchema } from '../../schemas/event-schema.js'
import * as eventService from '../../services/event-service.js'

export default async function listEventsRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Querystring: { from: string; to: string } }>(
    '/',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const { from, to } = listEventsQuerySchema.parse(req.query)
      const events = await eventService.list(fastify, req.user.sub, from, to)
      return reply.send({ data: events, error: null })
    },
  )
}
