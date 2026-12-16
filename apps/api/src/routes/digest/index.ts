import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import * as digestService from '../../services/digest-service.js'

const keepSchema = z.object({ index: z.number().int().min(0).max(50) }).strict()

// Epic 19 (FR-43) — /api/v1/digest
export default async function digestRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/today', auth, async (req, reply) => {
    return reply.send({ data: await digestService.today(fastify, req.user.sub), error: null })
  })

  fastify.post<{ Params: { id: string } }>('/:id/keep', auth, async (req, reply) => {
    const { index } = keepSchema.parse(req.body)
    return reply.send({
      data: await digestService.keep(fastify, req.user.sub, req.params.id, index),
      error: null,
    })
  })
}
