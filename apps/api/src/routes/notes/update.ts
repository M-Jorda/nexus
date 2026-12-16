import type { FastifyInstance } from 'fastify'
import { updateNoteSchema } from '../../schemas/note-schema.js'
import * as noteService from '../../services/note-service.js'

export default async function updateNoteRoute(fastify: FastifyInstance): Promise<void> {
  fastify.put<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = updateNoteSchema.parse(req.body)
    const note = await noteService.update(fastify, req.user.sub, req.params.id, body)
    return reply.send({ data: note, error: null })
  })
}
