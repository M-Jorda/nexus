import type { FastifyInstance } from 'fastify'
import createDreamRoute from './create.js'
import listDreamsRoute from './list.js'
import getDreamRoute from './get.js'
import updateDreamRoute from './update.js'
import deleteDreamRoute from './delete.js'

export default async function dreamsRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(createDreamRoute)
  await fastify.register(listDreamsRoute)
  await fastify.register(getDreamRoute)
  await fastify.register(updateDreamRoute)
  await fastify.register(deleteDreamRoute)
}
