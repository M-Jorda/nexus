import type { FastifyInstance } from 'fastify'
import createPersonRoute from './create.js'
import listPeopleRoute from './list.js'
import getPersonRoute from './get.js'
import updatePersonRoute from './update.js'
import deletePersonRoute from './delete.js'
import getPersonMentionsRoute from './mentions.js'

export default async function peopleRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(createPersonRoute)
  await fastify.register(listPeopleRoute)
  await fastify.register(getPersonRoute)
  await fastify.register(updatePersonRoute)
  await fastify.register(deletePersonRoute)
  await fastify.register(getPersonMentionsRoute)
}
