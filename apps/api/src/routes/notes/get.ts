import type { FastifyInstance } from 'fastify'
import * as noteService from '../../services/note-service.js'

export default async function getNoteRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const note = await noteService.get(fastify, req.user.sub, req.params.id)
    return reply.send({ data: note, error: null })
  })
}
