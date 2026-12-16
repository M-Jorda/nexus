import type { FastifyInstance } from 'fastify'
import { createMealEntrySchema, updateMealEntrySchema } from '../../schemas/nutrition-schema.js'
import * as nutritionService from '../../services/nutrition-service.js'

export default async function mealEntriesRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/entries', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = createMealEntrySchema.parse(req.body)
    const entry = await nutritionService.createEntry(fastify, req.user.sub, body)
    return reply.send({ data: entry, error: null })
  })

  fastify.put<{ Params: { id: string } }>(
    '/entries/:id',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const body = updateMealEntrySchema.parse(req.body)
      const entry = await nutritionService.updateEntry(fastify, req.user.sub, req.params.id, body)
      return reply.send({ data: entry, error: null })
    },
  )

  fastify.delete<{ Params: { id: string } }>(
    '/entries/:id',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      await nutritionService.deleteEntry(fastify, req.user.sub, req.params.id)
      return reply.send({ data: { deleted: true }, error: null })
    },
  )
}
