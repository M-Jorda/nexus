import type { FastifyInstance } from 'fastify'
import { favoriteFoodParamsSchema, favoriteFoodSchema } from '../../schemas/nutrition-schema.js'
import * as favoriteFoodService from '../../services/favorite-food-service.js'

export default async function favoriteFoodsRoute(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/favorites', auth, async (req, reply) => {
    return reply.send({ data: await favoriteFoodService.list(fastify, req.user.sub), error: null })
  })

  fastify.post('/favorites', auth, async (req, reply) => {
    const body = favoriteFoodSchema.parse(req.body)
    return reply.send({ data: await favoriteFoodService.save(fastify, req.user.sub, body), error: null })
  })

  fastify.delete<{ Params: { id: string } }>('/favorites/:id', auth, async (req, reply) => {
    const { id } = favoriteFoodParamsSchema.parse(req.params)
    await favoriteFoodService.remove(fastify, req.user.sub, id)
    return reply.send({ data: null, error: null })
  })
}
