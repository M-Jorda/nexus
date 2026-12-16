import type { FastifyInstance } from 'fastify'
import * as personService from '../../services/person-service.js'

export default async function deletePersonRoute(fastify: FastifyInstance): Promise<void> {
  fastify.delete<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    await personService.deletePerson(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { deleted: true }, error: null })
  })
}
