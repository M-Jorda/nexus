import type { FastifyInstance } from 'fastify'
import getMeRoute from './me.js'
import updateNutritionTargetsRoute from './nutrition-targets.js'
import updatePersonalInfoRoute from './personal-info.js'
import deleteMeRoute from './delete-me.js'

export default async function usersRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(getMeRoute)
  await fastify.register(updateNutritionTargetsRoute)
  await fastify.register(updatePersonalInfoRoute)
  await fastify.register(deleteMeRoute)
}
