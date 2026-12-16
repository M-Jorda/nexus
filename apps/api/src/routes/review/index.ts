import type { FastifyInstance } from 'fastify'
import * as revisionService from '../../services/revision-service.js'

// Epic 18 (FR-39) — /api/v1/review: the Accueil "à revoir" tile.
export default async function reviewRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/', auth, async (req, reply) => {
    return reply.send({ data: await revisionService.review(fastify, req.user.sub), error: null })
  })
}
