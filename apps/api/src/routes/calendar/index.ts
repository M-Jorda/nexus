import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import {
  completionParamsSchema,
  createCategorySchema,
  listEventsQuerySchema,
  updateCategorySchema,
} from '../../schemas/event-schema.js'
import * as calendarService from '../../services/calendar-service.js'

const categoryParams = z.object({ id: z.string().uuid() })

// Mel, 2026-09-27 — /api/v1/calendar: the whole calendar of a range, the
// domains and their colours, occurrences checked by hand.
export default async function calendarRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/', auth, async (req, reply) => {
    const { from, to } = listEventsQuerySchema.parse(req.query)
    return reply.send({ data: await calendarService.calendarRange(fastify, req.user.sub, from, to), error: null })
  })

  fastify.get('/categories', auth, async (req, reply) => {
    return reply.send({ data: await calendarService.listCategories(fastify, req.user.sub), error: null })
  })

  fastify.post('/categories', auth, async (req, reply) => {
    const input = createCategorySchema.parse(req.body)
    return reply.send({ data: await calendarService.createCategory(fastify, req.user.sub, input), error: null })
  })

  fastify.patch('/categories/:id', auth, async (req, reply) => {
    const { id } = categoryParams.parse(req.params)
    const input = updateCategorySchema.parse(req.body)
    return reply.send({ data: await calendarService.updateCategory(fastify, req.user.sub, id, input), error: null })
  })

  fastify.delete('/categories/:id', auth, async (req, reply) => {
    const { id } = categoryParams.parse(req.params)
    await calendarService.deleteCategory(fastify, req.user.sub, id)
    return reply.send({ data: { deleted: true }, error: null })
  })

  fastify.put('/completions/:id/:date', auth, async (req, reply) => {
    const { id, date } = completionParamsSchema.parse(req.params)
    await calendarService.setCompletion(fastify, req.user.sub, id, date, true)
    return reply.send({ data: { done: true }, error: null })
  })

  fastify.delete('/completions/:id/:date', auth, async (req, reply) => {
    const { id, date } = completionParamsSchema.parse(req.params)
    await calendarService.setCompletion(fastify, req.user.sub, id, date, false)
    return reply.send({ data: { done: false }, error: null })
  })
}
