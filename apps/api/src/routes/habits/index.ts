import type { FastifyInstance } from 'fastify'
import createHabitRoute from './create.js'
import listHabitsRoute from './list.js'
import getHabitRoute from './get.js'
import updateHabitRoute from './update.js'
import logHabitRoute from './log.js'
import getHabitLogsRoute from './logs.js'

export default async function habitsRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(createHabitRoute)
  await fastify.register(listHabitsRoute)
  await fastify.register(getHabitRoute)
  await fastify.register(updateHabitRoute)
  await fastify.register(logHabitRoute)
  await fastify.register(getHabitLogsRoute)
}
