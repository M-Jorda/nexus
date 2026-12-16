import type { FastifyInstance } from 'fastify'
import createEventRoute from './create.js'
import listEventsRoute from './list.js'
import getEventRoute from './get.js'
import updateEventRoute from './update.js'
import deleteEventRoute from './delete.js'

export default async function eventsRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(createEventRoute)
  await fastify.register(listEventsRoute)
  await fastify.register(getEventRoute)
  await fastify.register(updateEventRoute)
  await fastify.register(deleteEventRoute)
}
