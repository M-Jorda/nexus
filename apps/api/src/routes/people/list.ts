import type { FastifyInstance } from 'fastify'
import { listPeopleQuerySchema } from '../../schemas/person-schema.js'
import * as personService from '../../services/person-service.js'

export default async function listPeopleRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const query = listPeopleQuerySchema.parse(req.query)
    const people = await personService.list(fastify, req.user.sub, query)
    return reply.send({ data: people, error: null })
  })
}
