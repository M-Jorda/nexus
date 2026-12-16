import type { FastifyInstance } from 'fastify'
import searchIngredientsRoute from './search.js'
import getBarcodeRoute from './barcode.js'
import mealEntriesRoute from './entries.js'
import getNutritionLogsRoute from './logs.js'
import favoriteFoodsRoute from './favorites.js'

export default async function nutritionRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(searchIngredientsRoute)
  await fastify.register(getBarcodeRoute)
  await fastify.register(mealEntriesRoute)
  await fastify.register(getNutritionLogsRoute)
  await fastify.register(favoriteFoodsRoute)
}
