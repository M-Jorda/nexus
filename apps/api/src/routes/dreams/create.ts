import type { FastifyInstance } from 'fastify'
import { createDreamSchema } from '../../schemas/dream-schema.js'
import * as dreamService from '../../services/dream-service.js'

export default async function createDreamRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = createDreamSchema.parse(req.body)
    const dream = await dreamService.create(fastify, req.user.sub, body)
    return reply.send({ data: dream, error: null })
  })
}
