import type { FastifyInstance } from 'fastify'
import { createPersonSchema } from '../../schemas/person-schema.js'
import * as personService from '../../services/person-service.js'

export default async function createPersonRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = createPersonSchema.parse(req.body)
    const person = await personService.create(fastify, req.user.sub, body)
    return reply.send({ data: person, error: null })
  })
}
