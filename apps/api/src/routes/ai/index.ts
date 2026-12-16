import type { FastifyInstance } from 'fastify'
import transcribeRoute from './transcribe.js'
import aiJsonRoute from './json.js'
import aiVisionRoute from './vision.js'

export default async function aiRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(transcribeRoute)
  await fastify.register(aiJsonRoute)
  await fastify.register(aiVisionRoute)
}
