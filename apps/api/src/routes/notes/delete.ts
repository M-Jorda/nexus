import type { FastifyInstance } from 'fastify'
import * as noteService from '../../services/note-service.js'

export default async function deleteNoteRoute(fastify: FastifyInstance): Promise<void> {
  fastify.delete<{ Params: { id: string } }>('/:id', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    await noteService.deleteNote(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { deleted: true }, error: null })
  })
}
