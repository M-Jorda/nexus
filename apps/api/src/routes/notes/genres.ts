import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { GENRE_COLORS } from '@nexus/types'
import * as genres from '../../services/note-genre-service.js'

// Mel, 2026-10-05 — Esprit's genres, edited by Mel (online; the notes' own
// choices travel with them through sync). After a change that frees notes
// or accepts genres, the AI files the notes again soon.
const idParams = z.object({ id: z.string().uuid() })
const patchBody = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  color: z.enum(GENRE_COLORS).optional(),
  description: z.string().max(300).optional(),
})
const mergeBody = z.object({ intoId: z.string().uuid() })

export default async function noteGenreRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }
  const prisma = () => fastify.prisma as unknown as PrismaClient

  fastify.get('/genres', auth, async (req, reply) => {
    return reply.send({ data: await genres.listGenres(prisma(), req.user.sub), error: null })
  })

  fastify.post('/genres/:id/accept', auth, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const genre = await genres.acceptGenre(prisma(), req.user.sub, id)
    await genres.classifySoon()
    return reply.send({ data: genre, error: null })
  })

  fastify.patch('/genres/:id', auth, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const body = patchBody.parse(req.body)
    const patch = {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.color !== undefined ? { color: body.color } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
    }
    return reply.send({ data: await genres.updateGenre(prisma(), req.user.sub, id, patch), error: null })
  })

  fastify.post('/genres/:id/merge', auth, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const { intoId } = mergeBody.parse(req.body)
    await genres.mergeGenre(prisma(), req.user.sub, id, intoId)
    return reply.send({ data: { merged: true }, error: null })
  })

  fastify.delete('/genres/:id', auth, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    await genres.deleteGenre(prisma(), req.user.sub, id)
    await genres.classifySoon()
    return reply.send({ data: { deleted: true }, error: null })
  })

  // "Ranger maintenant": the first set of genres proposed, or the notes filed.
  fastify.post('/genres/reread', auth, async (req, reply) => {
    const queued = await genres.rereadOldNotes(prisma(), req.user.sub)
    await genres.classifySoon()
    return reply.send({ data: { queued }, error: null })
  })

  fastify.post('/genres/classify', auth, async (_req, reply) => {
    await genres.classifySoon()
    return reply.send({ data: { queued: true }, error: null })
  })
}
