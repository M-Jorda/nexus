import type { FastifyInstance } from 'fastify'
import { createNoteSchema } from '../../schemas/note-schema.js'
import * as noteService from '../../services/note-service.js'

export default async function createNoteRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = createNoteSchema.parse(req.body)
    const note = await noteService.create(fastify, req.user.sub, body)
    return reply.send({ data: note, error: null })
  })
}
