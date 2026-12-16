import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import type { Note as PrismaNote } from '@prisma/client'
import type { Note } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import { tagNote } from './ai/tagger-service.js'
import { AI_RETRY_JOB_OPTIONS, RETRY_JOB_OPTIONS, embeddingQueue, graphQueue, sortQueue } from '../workers/queue-registry.js'
import type { CreateNoteInput, ListNotesQuery, UpdateNoteInput } from '../schemas/note-schema.js'
import { createIdempotently } from './idempotency.js'
import { cursorWhereClause, decodeCursor, encodeCursor } from '../lib/cursor.js'
import { noteGenreFields } from './note-genre-service.js'

interface ListNotesResult {
  items: Note[]
  nextCursor: string | null
}

// Prisma returns Date objects; the API contract (packages/types, ARCH's
// "ISO 8601 UTC strings in all API payloads") uses strings — convert at the
// service boundary so every exported function actually returns what its
// declared type promises, rather than relying on JSON.stringify's implicit
// Date-to-string behavior at the HTTP layer.
// Excludes Prisma's `embedding` column explicitly: it's an internal artifact
// of the Idea Graph pipeline (graph-service.ts queries it directly from
// Prisma), never consumed by any client, and can grow to a non-trivial size
// once populated — no client should pay for it in every notes response.
function toApiNote(note: PrismaNote): Note {
  const { embedding: _embedding, ...rest } = note
  return {
    ...rest,
    ...noteGenreFields(note),
    sortedAt: note.sortedAt?.toISOString() ?? null,
    archivedAt: note.archivedAt?.toISOString() ?? null,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
  }
}

async function findOwnedOrThrow(fastify: FastifyInstance, userId: string, noteId: string): Promise<PrismaNote> {
  const note = await fastify.prisma.note.findFirst({ where: { id: noteId, userId } })
  if (!note) {
    throw new NexusError('NOTE_NOT_FOUND', 404, 'Note not found')
  }
  return note
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'
}

// A mutation-then-enqueue race (another request deletes the note between our
// ownership check and the write) surfaces as Prisma's "record not found"
// error, which isn't a NexusError/ZodError — catch it here and normalize to
// the same 404 findOwnedOrThrow already uses, instead of leaking a 500.
async function runMutationOrNotFound<T>(mutation: () => Promise<T>): Promise<T> {
  try {
    return await mutation()
  } catch (err) {
    if (isRecordNotFound(err)) {
      throw new NexusError('NOTE_NOT_FOUND', 404, 'Note not found')
    }
    throw err
  }
}

// The note is already committed by the time we enqueue its follow-up jobs —
// a Redis/BullMQ failure here must not turn a successful write into an
// error response. Logged so queue health is still observable.
async function enqueueOrLog(fastify: FastifyInstance, jobName: string, enqueue: () => Promise<unknown>): Promise<void> {
  try {
    await enqueue()
  } catch (err) {
    fastify.log.error({ err, jobName }, 'note-service: failed to enqueue job')
  }
}

export async function create(fastify: FastifyInstance, userId: string, body: CreateNoteInput): Promise<Note> {
  return createIdempotently(
    fastify,
    userId,
    'note',
    body.idempotencyKey,
    body,
    async (entityId) => {
      const existing = await fastify.prisma.note.findFirst({ where: { id: entityId, userId } })
      return existing ? toApiNote(existing) : null
    },
    async () => {
      const { language, tags } = tagNote(body.content)
      const note = await fastify.prisma.note.create({
        data: { userId, content: body.content, language, tags },
      })

      await enqueueOrLog(fastify, 'generate-embeddings', () =>
        embeddingQueue.add('generate-embeddings', { entityType: 'note', entityId: note.id }, RETRY_JOB_OPTIONS),
      )
      await enqueueOrLog(fastify, 'sync-graph-node', () =>
        graphQueue.add(
          'sync-graph-node',
          { entityType: 'note', entityId: note.id, operation: 'upsert' },
          RETRY_JOB_OPTIONS,
        ),
      )
      // Story 17.2: the AI files the note into Mémoire Items.
      await enqueueOrLog(fastify, 'sort-note', () =>
        sortQueue.add('sort-note', { noteId: note.id }, AI_RETRY_JOB_OPTIONS),
      )

      return { id: note.id, entity: toApiNote(note) }
    },
  )
}

// `query.limit`/`query.cursor` are both optional and independent — omitting
// them returns every note unbounded, the exact pre-pagination behavior every
// existing caller (web/mobile) still relies on. See lib/cursor.ts for the
// cursor design rationale.
export async function list(fastify: FastifyInstance, userId: string, query: ListNotesQuery = {}): Promise<ListNotesResult> {
  const cursor = query.cursor ? decodeCursor(query.cursor) : null

  const notes = await fastify.prisma.note.findMany({
    where: { userId, ...(cursor && cursorWhereClause(cursor)) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    ...(query.limit !== undefined && { take: query.limit + 1 }),
  })

  if (query.limit === undefined) {
    return { items: notes.map(toApiNote), nextCursor: null }
  }

  const hasMore = notes.length > query.limit
  const page = hasMore ? notes.slice(0, query.limit) : notes
  const last = page.at(-1)
  const nextCursor = hasMore && last ? encodeCursor(last.createdAt, last.id) : null
  return { items: page.map(toApiNote), nextCursor }
}

export async function get(fastify: FastifyInstance, userId: string, noteId: string): Promise<Note> {
  const note = await findOwnedOrThrow(fastify, userId, noteId)
  return toApiNote(note)
}

export async function update(
  fastify: FastifyInstance,
  userId: string,
  noteId: string,
  body: UpdateNoteInput,
): Promise<Note> {
  await findOwnedOrThrow(fastify, userId, noteId)

  const { language, tags } = tagNote(body.content)
  const data = { content: body.content, language, tags }

  // Optimistic concurrency: see workout-service.ts::update's comment for the
  // full rationale (updateMany-as-compare-and-swap). Closes the "two
  // concurrent PUTs silently lose one" gap deferred-work.md flagged since
  // Story 2.1's review. Omitting `expectedUpdatedAt` preserves the prior
  // unconditional-update behavior.
  let note: PrismaNote
  if (body.expectedUpdatedAt !== undefined) {
    // See workout-service.ts::update's comment: Prisma silently no-ops
    // `updateMany` on a fully empty `data` object, so `updatedAt` is forced
    // in explicitly to guarantee there's always something to SET (content
    // is required here, so `data` is never actually empty today, but this
    // keeps the guarantee independent of that incidental fact).
    const result = await fastify.prisma.note.updateMany({
      where: { id: noteId, updatedAt: new Date(body.expectedUpdatedAt) },
      data: { ...data, updatedAt: new Date() },
    })
    if (result.count === 0) {
      const current = await fastify.prisma.note.findUnique({ where: { id: noteId } })
      if (!current) {
        throw new NexusError('NOTE_NOT_FOUND', 404, 'Note not found')
      }
      throw new NexusError('NOTE_CONFLICT', 409, 'This note was modified by another request since you last loaded it')
    }
    note = await fastify.prisma.note.findUniqueOrThrow({ where: { id: noteId } })
  } else {
    note = await runMutationOrNotFound(() => fastify.prisma.note.update({ where: { id: noteId }, data }))
  }

  // Edited content invalidates any previously computed embedding — re-enqueue
  // so it doesn't stay stale forever (see Dev Notes: not literally required
  // by AC4's wording, but required for FR-19's semantic similarity to work).
  await enqueueOrLog(fastify, 'generate-embeddings', () =>
    embeddingQueue.add('generate-embeddings', { entityType: 'note', entityId: note.id }, RETRY_JOB_OPTIONS),
  )
  await enqueueOrLog(fastify, 'sync-graph-node', () =>
    graphQueue.add('sync-graph-node', { entityType: 'note', entityId: note.id, operation: 'upsert' }, RETRY_JOB_OPTIONS),
  )

  return toApiNote(note)
}

export async function deleteNote(fastify: FastifyInstance, userId: string, noteId: string): Promise<void> {
  await findOwnedOrThrow(fastify, userId, noteId)
  await runMutationOrNotFound(() => fastify.prisma.note.delete({ where: { id: noteId } }))
  await enqueueOrLog(fastify, 'delete-graph-node', () =>
    graphQueue.add('delete-graph-node', { entityType: 'note', entityId: noteId, operation: 'delete' }, RETRY_JOB_OPTIONS),
  )
}
