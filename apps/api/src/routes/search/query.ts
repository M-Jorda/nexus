import type { FastifyInstance } from 'fastify'
import { searchQuerySchema } from '../../schemas/search-schema.js'
import * as searchService from '../../services/search-service.js'

export default async function searchQueryRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const { q } = searchQuerySchema.parse(req.query)
    const results = await searchService.search(fastify, req.user.sub, q)
    return reply.send({ data: results, error: null })
  })
}
