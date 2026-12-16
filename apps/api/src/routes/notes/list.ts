import type { FastifyInstance } from 'fastify'
import { listNotesQuerySchema } from '../../schemas/note-schema.js'
import * as noteService from '../../services/note-service.js'

export default async function listNotesRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const query = listNotesQuerySchema.parse(req.query)
    const { items, nextCursor } = await noteService.list(fastify, req.user.sub, query)
    // Additive, not part of the `{ data, error }` envelope — every existing
    // caller keeps reading `data` as the plain array it always was; only a
    // caller that opts into `limit`/`cursor` needs to look at this header.
    if (nextCursor) {
      reply.header('X-Next-Cursor', nextCursor)
    }
    return reply.send({ data: items, error: null })
  })
}
