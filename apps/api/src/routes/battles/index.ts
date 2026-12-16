import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { calendarDateSchema } from '../../lib/date-schema.js'
import * as battleService from '../../services/battle-service.js'

const title = z.string().trim().min(1).max(200)
const createSchema = z
  .object({
    title,
    deadline: calendarDateSchema,
    steps: z.array(z.string().trim().min(1).max(300)).max(30).optional(),
  })
  .strict()
const updateSchema = z
  .object({ title: title.optional(), deadline: calendarDateSchema.optional() })
  .strict()
const finishSchema = z.object({ status: z.enum(['won', 'abandoned']) }).strict()

// Epic 23 — /api/v1/battles (La Voie, le Feu)
export default async function battleRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/active', auth, async (req, reply) => {
    return reply.send({ data: await battleService.getActive(fastify, req.user.sub), error: null })
  })

  fastify.get('/', auth, async (req, reply) => {
    return reply.send({ data: await battleService.list(fastify, req.user.sub), error: null })
  })

  fastify.post('/', auth, async (req, reply) => {
    const body = createSchema.parse(req.body)
    return reply.send({
      data: await battleService.create(fastify, req.user.sub, body),
      error: null,
    })
  })

  fastify.patch<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    const body = updateSchema.parse(req.body)
    return reply.send({
      data: await battleService.update(fastify, req.user.sub, req.params.id, body),
      error: null,
    })
  })

  fastify.post<{ Params: { id: string } }>('/:id/finish', auth, async (req, reply) => {
    const { status } = finishSchema.parse(req.body)
    return reply.send({
      data: await battleService.finish(fastify, req.user.sub, req.params.id, status),
      error: null,
    })
  })
}
