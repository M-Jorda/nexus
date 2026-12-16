import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { NexusError } from '../lib/nexus-error.js'
import * as dreamService from './dream-service.js'

const { embeddingQueue, graphQueue, RETRY_JOB_OPTIONS } = vi.hoisted(() => ({
  embeddingQueue: { add: vi.fn() },
  graphQueue: { add: vi.fn() },
  RETRY_JOB_OPTIONS: { attempts: 5, backoff: { type: 'exponential' as const, delay: 2000 } },
}))

vi.mock('../workers/queue-registry.js', () => ({ embeddingQueue, graphQueue, RETRY_JOB_OPTIONS }))

const USER_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222'

interface FakeDream {
  id: string
  userId: string
  title: string | null
  narrative: string
  emotions: string[]
  symbols: string[]
  clarityRating: number | null
  embedding: number[]
  createdAt: Date
  updatedAt: Date
}

interface FakeSyncOperation {
  userId: string
  idempotencyKey: string
  entityType: string
  entityId: string
  success: boolean
}

function makeFakeFastify(initialDreams: FakeDream[] = []): FastifyInstance {
  const dreams = new Map(initialDreams.map((d) => [d.id, d]))
  // Minimal in-memory double of the SyncOperation ledger table —
  // createIdempotently (services/idempotency.ts) reads/writes it whenever a
  // call passes an idempotencyKey. Untouched (and irrelevant) for every
  // existing test here, which never passes one.
  const syncOps = new Map<string, FakeSyncOperation>()
  let counter = 0

  return {
    prisma: {
      syncOperation: {
        findUnique: vi.fn(async ({ where }: { where: { idempotencyKey: string } }) => {
          return syncOps.get(where.idempotencyKey) ?? null
        }),
        create: vi.fn(async ({ data }: { data: FakeSyncOperation }) => {
          if (syncOps.has(data.idempotencyKey)) {
            const err = new Error('Unique constraint failed') as Error & { code: string }
            err.code = 'P2002'
            throw err
          }
          syncOps.set(data.idempotencyKey, data)
          return data
        }),
      },
      dream: {
        create: vi.fn(async ({ data }: { data: Partial<FakeDream> & { userId: string; narrative: string } }) => {
          counter += 1
          const dream: FakeDream = {
            id: `dream-${counter}`,
            userId: data.userId,
            title: data.title ?? null,
            narrative: data.narrative,
            emotions: data.emotions ?? [],
            symbols: data.symbols ?? [],
            clarityRating: data.clarityRating ?? null,
            embedding: [],
            createdAt: new Date(2026, 0, counter),
            updatedAt: new Date(2026, 0, counter),
          }
          dreams.set(dream.id, dream)
          return { ...dream }
        }),
        findMany: vi.fn(
          async ({
            where,
            take,
          }: {
            where: { userId: string; AND: Array<{ OR?: Array<Record<string, unknown>>; emotions?: { has: string } }> }
            take?: number
          }) => {
            let results = [...dreams.values()].filter((d) => d.userId === where.userId)

            for (const filter of where.AND) {
              if (filter.emotions) {
                const emotion = filter.emotions.has
                results = results.filter((d) => d.emotions.includes(emotion))
              }
              if (filter.OR) {
                // Two different OR shapes share this branch: the `q` text
                // filter (title/narrative contains) and lib/cursor.ts's
                // pagination cursor (createdAt/id comparisons) — distinguish
                // by which keys the clauses actually carry.
                const orClauses = filter.OR
                const isCursorClause = orClauses.some((clause) => 'createdAt' in clause)
                if (isCursorClause) {
                  const beforeClause = orClauses[0] as { createdAt: { lt: Date } }
                  const tieClause = orClauses[1] as { createdAt: Date; id: { lt: string } }
                  const cursorTime = beforeClause.createdAt.lt.getTime()
                  const cursorId = tieClause.id.lt
                  results = results.filter(
                    (d) => d.createdAt.getTime() < cursorTime || (d.createdAt.getTime() === cursorTime && d.id < cursorId),
                  )
                } else {
                  const term = (
                    (orClauses[0]?.title as { contains: string } | undefined)?.contains ??
                    (orClauses[1]?.narrative as { contains: string } | undefined)?.contains ??
                    ''
                  ).toLowerCase()
                  results = results.filter(
                    (d) => d.title?.toLowerCase().includes(term) || d.narrative.toLowerCase().includes(term),
                  )
                }
              }
            }

            const sorted = results.sort((a, b) => {
              const byDate = b.createdAt.getTime() - a.createdAt.getTime()
              return byDate !== 0 ? byDate : a.id < b.id ? 1 : -1
            })
            const page = take !== undefined ? sorted.slice(0, take) : sorted
            return page.map((d) => ({ ...d }))
          },
        ),
        findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) => {
          const dream = dreams.get(where.id)
          if (!dream || dream.userId !== where.userId) return null
          return { ...dream }
        }),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<FakeDream> }) => {
          const dream = dreams.get(where.id)
          if (!dream) throw new Error('not found')
          Object.assign(dream, data, { updatedAt: new Date(2026, 1, 1) })
          return { ...dream }
        }),
        updateMany: vi.fn(
          async ({ where, data }: { where: { id: string; updatedAt: Date }; data: Partial<FakeDream> }) => {
            const dream = dreams.get(where.id)
            if (!dream || dream.updatedAt.getTime() !== where.updatedAt.getTime()) {
              return { count: 0 }
            }
            Object.assign(dream, data, { updatedAt: new Date(2026, 1, 1) })
            return { count: 1 }
          },
        ),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          const dream = dreams.get(where.id)
          return dream ? { ...dream } : null
        }),
        findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => {
          const dream = dreams.get(where.id)
          if (!dream) throw new Error('not found')
          return { ...dream }
        }),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => {
          const dream = dreams.get(where.id)
          dreams.delete(where.id)
          return dream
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

describe('dream-service', () => {
  describe('create', () => {
    it('AC1: stores all fields and enqueues both jobs with correct payloads', async () => {
      const fastify = makeFakeFastify()
      const dream = await dreamService.create(fastify, USER_ID, {
        title: 'Flying dream',
        narrative: 'I was flying over a bridge',
        emotions: ['Joy', 'Fear'],
        symbols: ['bridge', 'sky'],
        clarityRating: 4,
      })

      expect(dream.title).toBe('Flying dream')
      expect(dream.emotions).toEqual(['Joy', 'Fear'])
      expect(dream.clarityRating).toBe(4)
      expect(embeddingQueue.add).toHaveBeenCalledWith(
        'generate-embeddings',
        { entityType: 'dream', entityId: dream.id },
        RETRY_JOB_OPTIONS,
      )
      expect(graphQueue.add).toHaveBeenCalledWith(
        'sync-graph-node',
        { entityType: 'dream', entityId: dream.id, operation: 'upsert' },
        RETRY_JOB_OPTIONS,
      )
    })

    it('AC2: defaults title/emotions/symbols/clarityRating when only narrative is given', async () => {
      const fastify = makeFakeFastify()
      const dream = await dreamService.create(fastify, USER_ID, {
        narrative: 'I was flying…',
        emotions: [],
        symbols: [],
      })

      expect(dream.title).toBeNull()
      expect(dream.emotions).toEqual([])
      expect(dream.symbols).toEqual([])
      expect(dream.clarityRating).toBeNull()
    })

    // Deferred-work.md, Epic 10 review: "online-first, offline-fallback can
    // duplicate on an ambiguous timeout" — closed by reusing the same
    // SyncOperation idempotency ledger `/sync` writes to (see
    // services/idempotency.ts). No integration test file exists yet for the
    // dreams routes (unlike notes/events/nutrition/habits), so this proves
    // the fix at the service layer against the fake Prisma double instead.
    it('idempotencyKey: a repeated call with the same key returns the same dream, not a duplicate', async () => {
      const fastify = makeFakeFastify()
      const idempotencyKey = '33333333-3333-4333-8333-333333333333'

      const first = await dreamService.create(fastify, USER_ID, {
        narrative: 'Sent once, arrives twice',
        emotions: [],
        symbols: [],
        idempotencyKey,
      })
      const second = await dreamService.create(fastify, USER_ID, {
        narrative: 'A different body — must be ignored',
        emotions: [],
        symbols: [],
        idempotencyKey,
      })

      expect(second.id).toBe(first.id)
      expect(second.narrative).toBe('Sent once, arrives twice')

      const { items: dreams } = await dreamService.list(fastify, USER_ID, {})
      expect(dreams).toHaveLength(1)
    })
  })

  describe('list', () => {
    it('AC3: q filters case-insensitively across title and narrative', async () => {
      const fastify = makeFakeFastify()
      await dreamService.create(fastify, USER_ID, { narrative: 'Crossing a Bridge at dawn', emotions: [], symbols: [] })
      await dreamService.create(fastify, USER_ID, { narrative: 'Nothing relevant here', emotions: [], symbols: [] })

      const { items: results } = await dreamService.list(fastify, USER_ID, { q: 'bridge' })
      expect(results).toHaveLength(1)
      expect(results[0]?.narrative).toContain('Bridge')
    })

    it('AC4: emotion filters to dreams tagged with that exact emotion', async () => {
      const fastify = makeFakeFastify()
      await dreamService.create(fastify, USER_ID, { narrative: 'Scary one', emotions: ['Fear'], symbols: [] })
      await dreamService.create(fastify, USER_ID, { narrative: 'Happy one', emotions: ['Joy'], symbols: [] })

      const { items: results } = await dreamService.list(fastify, USER_ID, { emotion: 'Fear' })
      expect(results).toHaveLength(1)
      expect(results[0]?.emotions).toContain('Fear')
    })

    it('returns only the caller dreams sorted by createdAt desc', async () => {
      const fastify = makeFakeFastify()
      await dreamService.create(fastify, USER_ID, { narrative: 'First', emotions: [], symbols: [] })
      await dreamService.create(fastify, OTHER_USER_ID, { narrative: 'Not mine', emotions: [], symbols: [] })
      await dreamService.create(fastify, USER_ID, { narrative: 'Second', emotions: [], symbols: [] })

      const { items: dreams } = await dreamService.list(fastify, USER_ID, {})
      expect(dreams).toHaveLength(2)
      expect(dreams[0]?.narrative).toBe('Second')
      expect(dreams[1]?.narrative).toBe('First')
    })

    it('pagination: limit returns a page and a resumable cursor; the next page continues where it left off', async () => {
      const fastify = makeFakeFastify()
      await dreamService.create(fastify, USER_ID, { narrative: 'Oldest', emotions: [], symbols: [] })
      await dreamService.create(fastify, USER_ID, { narrative: 'Middle', emotions: [], symbols: [] })
      await dreamService.create(fastify, USER_ID, { narrative: 'Newest', emotions: [], symbols: [] })

      const firstPage = await dreamService.list(fastify, USER_ID, { limit: 2 })
      expect(firstPage.items.map((d) => d.narrative)).toEqual(['Newest', 'Middle'])
      expect(firstPage.nextCursor).not.toBeNull()

      const secondPage = await dreamService.list(fastify, USER_ID, { limit: 2, cursor: firstPage.nextCursor! })
      expect(secondPage.items.map((d) => d.narrative)).toEqual(['Oldest'])
      expect(secondPage.nextCursor).toBeNull()
    })
  })

  describe('get', () => {
    it('throws DREAM_NOT_FOUND for a dream owned by a different user', async () => {
      const fastify = makeFakeFastify()
      const dream = await dreamService.create(fastify, OTHER_USER_ID, { narrative: 'Not mine', emotions: [], symbols: [] })

      await expect(dreamService.get(fastify, USER_ID, dream.id)).rejects.toThrow(NexusError)
      await expect(dreamService.get(fastify, USER_ID, dream.id)).rejects.toMatchObject({
        code: 'DREAM_NOT_FOUND',
        statusCode: 404,
      })
    })
  })

  describe('update', () => {
    it('AC: re-enqueues both jobs on edit', async () => {
      const fastify = makeFakeFastify()
      const dream = await dreamService.create(fastify, USER_ID, { narrative: 'Original', emotions: [], symbols: [] })
      embeddingQueue.add.mockClear()
      graphQueue.add.mockClear()

      const updated = await dreamService.update(fastify, USER_ID, dream.id, {
        narrative: 'Updated narrative',
        emotions: ['Calm'],
        symbols: [],
      })

      expect(updated.narrative).toBe('Updated narrative')
      expect(embeddingQueue.add).toHaveBeenCalledWith(
        'generate-embeddings',
        { entityType: 'dream', entityId: dream.id },
        RETRY_JOB_OPTIONS,
      )
      expect(graphQueue.add).toHaveBeenCalledWith(
        'sync-graph-node',
        { entityType: 'dream', entityId: dream.id, operation: 'upsert' },
        RETRY_JOB_OPTIONS,
      )
    })

    it('throws DREAM_NOT_FOUND for a dream owned by a different user', async () => {
      const fastify = makeFakeFastify()
      const dream = await dreamService.create(fastify, OTHER_USER_ID, { narrative: 'Not mine', emotions: [], symbols: [] })

      await expect(
        dreamService.update(fastify, USER_ID, dream.id, { narrative: 'Hijack attempt', emotions: [], symbols: [] }),
      ).rejects.toMatchObject({ code: 'DREAM_NOT_FOUND', statusCode: 404 })
    })

    it('optimistic concurrency: succeeds when expectedUpdatedAt matches the stored row', async () => {
      const fastify = makeFakeFastify()
      const dream = await dreamService.create(fastify, USER_ID, { narrative: 'Original', emotions: [], symbols: [] })

      const updated = await dreamService.update(fastify, USER_ID, dream.id, {
        narrative: 'Edited',
        emotions: [],
        symbols: [],
        expectedUpdatedAt: dream.updatedAt,
      })

      expect(updated.narrative).toBe('Edited')
    })

    it('optimistic concurrency: throws DREAM_CONFLICT when expectedUpdatedAt does not match the stored row (a concurrent writer got there first)', async () => {
      const fastify = makeFakeFastify()
      const dream = await dreamService.create(fastify, USER_ID, { narrative: 'Original', emotions: [], symbols: [] })

      await expect(
        dreamService.update(fastify, USER_ID, dream.id, {
          narrative: 'Stale writer',
          emotions: [],
          symbols: [],
          expectedUpdatedAt: '2020-01-01T00:00:00.000Z',
        }),
      ).rejects.toMatchObject({ code: 'DREAM_CONFLICT', statusCode: 409 })
    })
  })

  describe('deleteDream', () => {
    it('AC5: enqueues delete-graph-node', async () => {
      const fastify = makeFakeFastify()
      const dream = await dreamService.create(fastify, USER_ID, { narrative: 'To be deleted', emotions: [], symbols: [] })
      graphQueue.add.mockClear()

      await dreamService.deleteDream(fastify, USER_ID, dream.id)

      expect(graphQueue.add).toHaveBeenCalledWith(
        'delete-graph-node',
        { entityType: 'dream', entityId: dream.id, operation: 'delete' },
        RETRY_JOB_OPTIONS,
      )
    })

    it('throws DREAM_NOT_FOUND for a dream owned by a different user', async () => {
      const fastify = makeFakeFastify()
      const dream = await dreamService.create(fastify, OTHER_USER_ID, { narrative: 'Not mine', emotions: [], symbols: [] })

      await expect(dreamService.deleteDream(fastify, USER_ID, dream.id)).rejects.toMatchObject({
        code: 'DREAM_NOT_FOUND',
        statusCode: 404,
      })
    })
  })
})
