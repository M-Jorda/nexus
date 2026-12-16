import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { NexusError } from '../lib/nexus-error.js'
import * as noteService from './note-service.js'

const { embeddingQueue, graphQueue, sortQueue, AI_RETRY_JOB_OPTIONS, RETRY_JOB_OPTIONS } = vi.hoisted(() => ({
  embeddingQueue: { add: vi.fn() },
  graphQueue: { add: vi.fn() },
  sortQueue: { add: vi.fn() },
  AI_RETRY_JOB_OPTIONS: { attempts: 5, backoff: { type: 'exponential' as const, delay: 30_000 } },
  RETRY_JOB_OPTIONS: { attempts: 5, backoff: { type: 'exponential' as const, delay: 2000 } },
}))

vi.mock('../workers/queue-registry.js', () => ({
  embeddingQueue,
  graphQueue,
  sortQueue,
  AI_RETRY_JOB_OPTIONS,
  RETRY_JOB_OPTIONS,
}))

const USER_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222'

interface FakeNote {
  id: string
  userId: string
  content: string
  tags: string[]
  language: string | null
  embedding: number[]
  pendingTranscription: boolean
  createdAt: Date
  updatedAt: Date
}

function makeFakeFastify(initialNotes: FakeNote[] = []): FastifyInstance {
  const notes = new Map(initialNotes.map((n) => [n.id, n]))
  let counter = 0

  return {
    prisma: {
      note: {
        create: vi.fn(async ({ data }: { data: Partial<FakeNote> & { userId: string; content: string } }) => {
          counter += 1
          const note: FakeNote = {
            id: `note-${counter}`,
            userId: data.userId,
            content: data.content,
            tags: data.tags ?? [],
            language: data.language ?? null,
            embedding: [],
            pendingTranscription: false,
            createdAt: new Date(2026, 0, counter),
            updatedAt: new Date(2026, 0, counter),
          }
          notes.set(note.id, note)
          return { ...note }
        }),
        findMany: vi.fn(
          async ({
            where,
            take,
          }: {
            where: { userId: string; OR?: Array<Record<string, unknown>> }
            take?: number
          }) => {
            let results = [...notes.values()].filter((n) => n.userId === where.userId)

            // lib/cursor.ts's pagination cursor shape — see
            // dream-service.test.ts's findMany mock for the identical pattern.
            if (where.OR) {
              const beforeClause = where.OR[0] as { createdAt: { lt: Date } }
              const tieClause = where.OR[1] as { createdAt: Date; id: { lt: string } }
              const cursorTime = beforeClause.createdAt.lt.getTime()
              const cursorId = tieClause.id.lt
              results = results.filter(
                (n) => n.createdAt.getTime() < cursorTime || (n.createdAt.getTime() === cursorTime && n.id < cursorId),
              )
            }

            const sorted = results.sort((a, b) => {
              const byDate = b.createdAt.getTime() - a.createdAt.getTime()
              return byDate !== 0 ? byDate : a.id < b.id ? 1 : -1
            })
            const page = take !== undefined ? sorted.slice(0, take) : sorted
            return page.map((n) => ({ ...n }))
          },
        ),
        findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) => {
          const note = notes.get(where.id)
          if (!note || note.userId !== where.userId) return null
          return { ...note }
        }),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<FakeNote> }) => {
          const note = notes.get(where.id)
          if (!note) throw new Error('not found')
          Object.assign(note, data, { updatedAt: new Date(2026, 1, 1) })
          return { ...note }
        }),
        updateMany: vi.fn(
          async ({ where, data }: { where: { id: string; updatedAt: Date }; data: Partial<FakeNote> }) => {
            const note = notes.get(where.id)
            if (!note || note.updatedAt.getTime() !== where.updatedAt.getTime()) {
              return { count: 0 }
            }
            Object.assign(note, data, { updatedAt: new Date(2026, 1, 1) })
            return { count: 1 }
          },
        ),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          const note = notes.get(where.id)
          return note ? { ...note } : null
        }),
        findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => {
          const note = notes.get(where.id)
          if (!note) throw new Error('not found')
          return { ...note }
        }),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => {
          const note = notes.get(where.id)
          notes.delete(where.id)
          return note
        }),
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any
}

beforeEach(() => {
  embeddingQueue.add.mockClear()
  graphQueue.add.mockClear()
})

describe('note-service', () => {
  describe('create', () => {
    it('AC1: computes tags/language and enqueues both jobs with correct payloads', async () => {
      const fastify = makeFakeFastify()
      const note = await noteService.create(fastify, USER_ID, { content: 'Acheter du pain demain' })

      expect(note.tags).toEqual(['task'])
      expect(note.language).toBe('fr')
      expect(embeddingQueue.add).toHaveBeenCalledWith(
        'generate-embeddings',
        { entityType: 'note', entityId: note.id },
        RETRY_JOB_OPTIONS,
      )
      expect(graphQueue.add).toHaveBeenCalledWith(
        'sync-graph-node',
        { entityType: 'note', entityId: note.id, operation: 'upsert' },
        RETRY_JOB_OPTIONS,
      )
      // Story 17.2: a new note is queued for AI sorting.
      expect(sortQueue.add).toHaveBeenCalledWith('sort-note', { noteId: note.id }, AI_RETRY_JOB_OPTIONS)
    })
  })

  describe('list', () => {
    it('AC3: returns only the caller notes sorted by createdAt desc', async () => {
      const fastify = makeFakeFastify()
      await noteService.create(fastify, USER_ID, { content: 'First reflection here' })
      await noteService.create(fastify, OTHER_USER_ID, { content: 'Not mine' })
      await noteService.create(fastify, USER_ID, { content: 'Second reflection here' })

      const { items: notes } = await noteService.list(fastify, USER_ID)
      expect(notes).toHaveLength(2)
      expect(notes[0]?.content).toBe('Second reflection here')
      expect(notes[1]?.content).toBe('First reflection here')
    })

    it('pagination: limit returns a page and a resumable cursor; the next page continues where it left off, and omitting limit returns everything unbounded', async () => {
      const fastify = makeFakeFastify()
      await noteService.create(fastify, USER_ID, { content: 'Oldest' })
      await noteService.create(fastify, USER_ID, { content: 'Middle' })
      await noteService.create(fastify, USER_ID, { content: 'Newest' })

      const unbounded = await noteService.list(fastify, USER_ID)
      expect(unbounded.items).toHaveLength(3)
      expect(unbounded.nextCursor).toBeNull()

      const firstPage = await noteService.list(fastify, USER_ID, { limit: 2 })
      expect(firstPage.items.map((n) => n.content)).toEqual(['Newest', 'Middle'])
      expect(firstPage.nextCursor).not.toBeNull()

      const secondPage = await noteService.list(fastify, USER_ID, { limit: 2, cursor: firstPage.nextCursor! })
      expect(secondPage.items.map((n) => n.content)).toEqual(['Oldest'])
      expect(secondPage.nextCursor).toBeNull()
    })
  })

  describe('get', () => {
    it('throws NOTE_NOT_FOUND for a note owned by a different user', async () => {
      const fastify = makeFakeFastify()
      const note = await noteService.create(fastify, OTHER_USER_ID, { content: 'Not mine at all' })

      await expect(noteService.get(fastify, USER_ID, note.id)).rejects.toThrow(NexusError)
      await expect(noteService.get(fastify, USER_ID, note.id)).rejects.toMatchObject({
        code: 'NOTE_NOT_FOUND',
        statusCode: 404,
      })
    })
  })

  describe('update', () => {
    it('AC4: re-computes tags/language and re-enqueues jobs', async () => {
      const fastify = makeFakeFastify()
      const note = await noteService.create(fastify, USER_ID, { content: 'Buy groceries tomorrow' })
      embeddingQueue.add.mockClear()
      graphQueue.add.mockClear()

      const updated = await noteService.update(fastify, USER_ID, note.id, { content: 'Acheter du pain demain' })

      expect(updated.tags).toEqual(['task'])
      expect(updated.language).toBe('fr')
      expect(embeddingQueue.add).toHaveBeenCalledWith(
        'generate-embeddings',
        { entityType: 'note', entityId: note.id },
        RETRY_JOB_OPTIONS,
      )
      expect(graphQueue.add).toHaveBeenCalledWith(
        'sync-graph-node',
        { entityType: 'note', entityId: note.id, operation: 'upsert' },
        RETRY_JOB_OPTIONS,
      )
    })

    it('throws NOTE_NOT_FOUND for a note owned by a different user', async () => {
      const fastify = makeFakeFastify()
      const note = await noteService.create(fastify, OTHER_USER_ID, { content: 'Not mine at all' })

      await expect(
        noteService.update(fastify, USER_ID, note.id, { content: 'Trying to hijack' }),
      ).rejects.toMatchObject({ code: 'NOTE_NOT_FOUND', statusCode: 404 })
    })

    it('optimistic concurrency: succeeds when expectedUpdatedAt matches the stored row', async () => {
      const fastify = makeFakeFastify()
      const note = await noteService.create(fastify, USER_ID, { content: 'Original' })

      const updated = await noteService.update(fastify, USER_ID, note.id, {
        content: 'Edited',
        expectedUpdatedAt: note.updatedAt,
      })

      expect(updated.content).toBe('Edited')
    })

    it('optimistic concurrency: throws NOTE_CONFLICT when expectedUpdatedAt does not match the stored row (a concurrent writer got there first)', async () => {
      const fastify = makeFakeFastify()
      const note = await noteService.create(fastify, USER_ID, { content: 'Original' })

      await expect(
        noteService.update(fastify, USER_ID, note.id, {
          content: 'Stale writer',
          expectedUpdatedAt: '2020-01-01T00:00:00.000Z',
        }),
      ).rejects.toMatchObject({ code: 'NOTE_CONFLICT', statusCode: 409 })
    })
  })

  describe('deleteNote', () => {
    it('AC5: enqueues delete-graph-node', async () => {
      const fastify = makeFakeFastify()
      const note = await noteService.create(fastify, USER_ID, { content: 'To be deleted soon' })
      graphQueue.add.mockClear()

      await noteService.deleteNote(fastify, USER_ID, note.id)

      expect(graphQueue.add).toHaveBeenCalledWith(
        'delete-graph-node',
        { entityType: 'note', entityId: note.id, operation: 'delete' },
        RETRY_JOB_OPTIONS,
      )
    })

    it('throws NOTE_NOT_FOUND for a note owned by a different user', async () => {
      const fastify = makeFakeFastify()
      const note = await noteService.create(fastify, OTHER_USER_ID, { content: 'Not mine at all' })

      await expect(noteService.deleteNote(fastify, USER_ID, note.id)).rejects.toMatchObject({
        code: 'NOTE_NOT_FOUND',
        statusCode: 404,
      })
    })
  })
})
