import type { FastifyInstance } from 'fastify'
import { updatePersonSchema } from '../../schemas/person-schema.js'
import * as personService from '../../services/person-service.js'

export default async function updatePersonRoute(fastify: FastifyInstance): Promise<void> {
  fastify.put<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = updatePersonSchema.parse(req.body)
    const person = await personService.update(fastify, req.user.sub, req.params.id, body)
    return reply.send({ data: person, error: null })
  })
}
