import type { FastifyInstance } from 'fastify'
import { favoriteRecipeSchema, logRecipeSchema, saveRecipeSchema } from '../../schemas/recipe-schema.js'
import * as recipeService from '../../services/recipe-service.js'

// Epic 14 — /api/v1/recipes
export default async function recipeRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/', auth, async (req, reply) => {
    return reply.send({ data: await recipeService.list(fastify, req.user.sub), error: null })
  })

  fastify.post('/', auth, async (req, reply) => {
    const body = saveRecipeSchema.parse(req.body)
    return reply.send({ data: await recipeService.create(fastify, req.user.sub, body), error: null })
  })

  fastify.put<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    const body = saveRecipeSchema.parse(req.body)
    return reply.send({ data: await recipeService.update(fastify, req.user.sub, req.params.id, body), error: null })
  })

  fastify.post<{ Params: { id: string } }>('/:id/favorite', auth, async (req, reply) => {
    const { favorite } = favoriteRecipeSchema.parse(req.body)
    return reply.send({ data: await recipeService.setFavorite(fastify, req.user.sub, req.params.id, favorite), error: null })
  })

  fastify.post<{ Params: { id: string } }>('/:id/log', auth, async (req, reply) => {
    const body = logRecipeSchema.parse(req.body)
    return reply.send({ data: await recipeService.log(fastify, req.user.sub, req.params.id, body), error: null })
  })

  fastify.delete<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    await recipeService.remove(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { deleted: true }, error: null })
  })
}
