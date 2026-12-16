import type { FastifyInstance } from 'fastify'
import createWorkoutRoute from './create.js'
import listWorkoutsRoute from './list.js'
import getWorkoutRoute from './get.js'
import updateWorkoutRoute from './update.js'
import deleteWorkoutRoute from './delete.js'

export default async function workoutsRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(createWorkoutRoute)
  await fastify.register(listWorkoutsRoute)
  await fastify.register(getWorkoutRoute)
  await fastify.register(updateWorkoutRoute)
  await fastify.register(deleteWorkoutRoute)
}
