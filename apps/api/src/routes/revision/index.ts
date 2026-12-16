import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import * as revisionService from '../../services/revision-service.js'

const setKindSchema = z.object({ kind: z.enum(['interview', 'correction']).nullable() }).strict()

// Epic 18 (FR-39) — /api/v1/revision
export default async function revisionRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/upcoming', auth, async (req, reply) => {
    return reply.send({ data: await revisionService.upcoming(fastify, req.user.sub), error: null })
  })

  fastify.get<{ Params: { eventId: string } }>('/:eventId', auth, async (req, reply) => {
    return reply.send({
      data: await revisionService.forEvent(fastify, req.user.sub, req.params.eventId),
      error: null,
    })
  })

  fastify.put<{ Params: { eventId: string } }>('/:eventId/kind', auth, async (req, reply) => {
    const { kind } = setKindSchema.parse(req.body)
    return reply.send({
      data: await revisionService.setKind(fastify, req.user.sub, req.params.eventId, kind),
      error: null,
    })
  })
}
