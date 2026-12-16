import type { FastifyInstance } from 'fastify'
import * as personService from '../../services/person-service.js'

export default async function getPersonRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const person = await personService.get(fastify, req.user.sub, req.params.id)
    return reply.send({ data: person, error: null })
  })
}
