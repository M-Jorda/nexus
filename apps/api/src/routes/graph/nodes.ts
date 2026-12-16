import type { FastifyInstance } from 'fastify'
import { listGraphNodesQuerySchema } from '../../schemas/graph-schema.js'
import * as graphService from '../../services/graph-service.js'

export default async function getGraphNodesRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Querystring: { type?: 'note' | 'dream' } }>(
    '/nodes',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const { type } = listGraphNodesQuerySchema.parse(req.query)
      const result = await graphService.getNodes(fastify.neo4j, req.user.sub, type)
      return reply.send({ data: result, error: null })
    },
  )
}
