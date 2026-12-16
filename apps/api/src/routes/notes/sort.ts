import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { NexusError } from '../../lib/nexus-error.js'
import { findUnsortedForUser } from '../../services/catch-up-service.js'
import * as aiActions from '../../services/ai-action-service.js'
import { AI_RETRY_JOB_OPTIONS, sortQueue } from '../../workers/queue-registry.js'

// Mel, 2026-10-06 — the AI on demand from the notes: « Traiter maintenant »
// sorts every note still waiting; « Retraiter avec l'IA » undoes what the AI
// drew from one note and sorts it again (a dinner filed as a task, say).
const idParams = z.object({ id: z.string().uuid() })

// One job per note at a time: a double tap doesn't sort it twice.
const enqueue = (noteId: string) =>
  sortQueue.add('sort-note', { noteId }, { ...AI_RETRY_JOB_OPTIONS, jobId: `sort-now-${noteId}` })

export default async function noteSortRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }
  const prisma = () => fastify.prisma as unknown as PrismaClient

  fastify.post('/sort-pending', auth, async (req, reply) => {
    const ids = await findUnsortedForUser(prisma(), req.user.sub)
    await Promise.all(ids.map(enqueue))
    return reply.send({ data: { queued: ids.length }, error: null })
  })

  fastify.post('/:id/resort', auth, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const userId = req.user.sub
    const note = await fastify.prisma.note.findFirst({ where: { id, userId }, select: { id: true } })
    if (!note) throw new NexusError('NOTE_NOT_FOUND', 404, 'Note not found')
    // What the AI drew from it, undone as Mel's own « Annuler » would.
    const applied = await fastify.prisma.aiAction.findMany({
      where: { userId, sourceNoteId: id, status: 'applied' },
      select: { id: true },
      orderBy: { createdAt: 'desc' },
    })
    let undone = 0
    for (const action of applied) {
      try {
        await aiActions.undo(fastify, userId, action.id)
        undone += 1
      } catch (err) {
        // Undone meanwhile (a fact gone with its person): nothing left to do.
        if (!(err instanceof NexusError && err.code === 'AI_ACTION_NOT_UNDOABLE')) throw err
      }
    }
    await fastify.prisma.note.update({ where: { id }, data: { sortedAt: null } })
    await enqueue(id)
    return reply.send({ data: { undone, queued: 1 }, error: null })
  })
}
