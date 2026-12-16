import type { FastifyInstance } from 'fastify'
import { updateDreamSchema } from '../../schemas/dream-schema.js'
import * as dreamService from '../../services/dream-service.js'

export default async function updateDreamRoute(fastify: FastifyInstance): Promise<void> {
  fastify.put<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = updateDreamSchema.parse(req.body)
    const dream = await dreamService.update(fastify, req.user.sub, req.params.id, body)
    return reply.send({ data: dream, error: null })
  })
}
