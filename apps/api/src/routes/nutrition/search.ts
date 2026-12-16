import type { FastifyInstance } from 'fastify'
import { searchIngredientsSchema } from '../../schemas/nutrition-schema.js'
import * as nutritionService from '../../services/nutrition-service.js'

export default async function searchIngredientsRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Querystring: { q: string } }>(
    '/search',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const { q } = searchIngredientsSchema.parse(req.query)
      const results = await nutritionService.searchIngredients(fastify, q)
      return reply.send({ data: { results }, error: null })
    },
  )
}
