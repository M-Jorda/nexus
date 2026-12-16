import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import type { Dream as PrismaDream } from '@prisma/client'
import type { Dream } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import { RETRY_JOB_OPTIONS, embeddingQueue, graphQueue } from '../workers/queue-registry.js'
import type { CreateDreamInput, ListDreamsQuery, UpdateDreamInput } from '../schemas/dream-schema.js'
import { createIdempotently } from './idempotency.js'
import { cursorWhereClause, decodeCursor, encodeCursor } from '../lib/cursor.js'

interface ListDreamsResult {
  items: Dream[]
  nextCursor: string | null
}

// Prisma returns Date objects; the API contract (packages/types, ARCH's
// "ISO 8601 UTC strings in all API payloads") uses strings — convert at the
// service boundary, same as note-service.ts's toApiNote.
// Excludes Prisma's `embedding` column explicitly — same rationale as
// note-service.ts's toApiNote.
function toApiDream(dream: PrismaDream): Dream {
  const { embedding: _embedding, ...rest } = dream
  return {
    ...rest,
    title: dream.title ?? null,
    createdAt: dream.createdAt.toISOString(),
    updatedAt: dream.updatedAt.toISOString(),
  }
}

async function findOwnedOrThrow(fastify: FastifyInstance, userId: string, dreamId: string): Promise<PrismaDream> {
  const dream = await fastify.prisma.dream.findFirst({ where: { id: dreamId, userId } })
  if (!dream) {
    throw new NexusError('DREAM_NOT_FOUND', 404, 'Dream not found')
  }
  return dream
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'
}

// A mutation-then-enqueue race (another request deletes the dream between our
// ownership check and the write) surfaces as Prisma's "record not found"
// error, which isn't a NexusError/ZodError — catch it here and normalize to
// the same 404 findOwnedOrThrow already uses, instead of leaking a 500.
async function runMutationOrNotFound<T>(mutation: () => Promise<T>): Promise<T> {
  try {
    return await mutation()
  } catch (err) {
    if (isRecordNotFound(err)) {
      throw new NexusError('DREAM_NOT_FOUND', 404, 'Dream not found')
    }
    throw err
  }
}

// The dream is already committed by the time we enqueue its follow-up jobs —
// a Redis/BullMQ failure here must not turn a successful write into an error
// response. Logged so queue health is still observable.
async function enqueueOrLog(fastify: FastifyInstance, jobName: string, enqueue: () => Promise<unknown>): Promise<void> {
  try {
    await enqueue()
  } catch (err) {
    fastify.log.error({ err, jobName }, 'dream-service: failed to enqueue job')
  }
}

export async function create(fastify: FastifyInstance, userId: string, body: CreateDreamInput): Promise<Dream> {
  return createIdempotently(
    fastify,
    userId,
    'dream',
    body.idempotencyKey,
    body,
    async (entityId) => {
      const existing = await fastify.prisma.dream.findFirst({ where: { id: entityId, userId } })
      return existing ? toApiDream(existing) : null
    },
    async () => {
      const dream = await fastify.prisma.dream.create({
        data: {
          userId,
          title: body.title ?? null,
          narrative: body.narrative,
          emotions: body.emotions,
          symbols: body.symbols,
          clarityRating: body.clarityRating ?? null,
        },
      })

      await enqueueOrLog(fastify, 'generate-embeddings', () =>
        embeddingQueue.add('generate-embeddings', { entityType: 'dream', entityId: dream.id }, RETRY_JOB_OPTIONS),
      )
      await enqueueOrLog(fastify, 'sync-graph-node', () =>
        graphQueue.add(
          'sync-graph-node',
          { entityType: 'dream', entityId: dream.id, operation: 'upsert' },
          RETRY_JOB_OPTIONS,
        ),
      )

      return { id: dream.id, entity: toApiDream(dream) }
    },
  )
}

// `query.limit`/`query.cursor` are both optional and independent of the
// q/emotion filters and of each other — omitting them returns every matching
// dream unbounded, the exact pre-pagination behavior every existing caller
// still relies on. See lib/cursor.ts for the cursor design rationale.
export async function list(fastify: FastifyInstance, userId: string, query: ListDreamsQuery): Promise<ListDreamsResult> {
  const filters: Prisma.DreamWhereInput[] = []

  if (query.q) {
    filters.push({
      OR: [
        { title: { contains: query.q, mode: 'insensitive' } },
        { narrative: { contains: query.q, mode: 'insensitive' } },
      ],
    })
  }

  // Array-contains-one-element ("tagged with emotion X"), not the string
  // `contains` operator used for `q` above — `has` compiles to Postgres' `@>`
  // and is the only Prisma operator matching AC4's single-tag filter.
  if (query.emotion) {
    filters.push({ emotions: { has: query.emotion } })
  }

  const cursor = query.cursor ? decodeCursor(query.cursor) : null
  if (cursor) {
    filters.push(cursorWhereClause(cursor) as Prisma.DreamWhereInput)
  }

  const dreams = await fastify.prisma.dream.findMany({
    where: { userId, AND: filters },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    ...(query.limit !== undefined && { take: query.limit + 1 }),
  })

  if (query.limit === undefined) {
    return { items: dreams.map(toApiDream), nextCursor: null }
  }

  const hasMore = dreams.length > query.limit
  const page = hasMore ? dreams.slice(0, query.limit) : dreams
  const last = page.at(-1)
  const nextCursor = hasMore && last ? encodeCursor(last.createdAt, last.id) : null
  return { items: page.map(toApiDream), nextCursor }
}

export async function get(fastify: FastifyInstance, userId: string, dreamId: string): Promise<Dream> {
  const dream = await findOwnedOrThrow(fastify, userId, dreamId)
  return toApiDream(dream)
}

export async function update(
  fastify: FastifyInstance,
  userId: string,
  dreamId: string,
  body: UpdateDreamInput,
): Promise<Dream> {
  await findOwnedOrThrow(fastify, userId, dreamId)

  const data = {
    title: body.title ?? null,
    narrative: body.narrative,
    emotions: body.emotions,
    symbols: body.symbols,
    clarityRating: body.clarityRating ?? null,
  }

  // Optimistic concurrency — see workout-service.ts::update's comment for
  // the full rationale. Omitting `expectedUpdatedAt` preserves the prior
  // unconditional-update behavior.
  let dream: PrismaDream
  if (body.expectedUpdatedAt !== undefined) {
    // See workout-service.ts::update's comment: Prisma silently no-ops
    // `updateMany` on a fully empty `data` object, so `updatedAt` is forced
    // in explicitly to guarantee there's always something to SET (narrative
    // is required here, so `data` is never actually empty today, but this
    // keeps the guarantee independent of that incidental fact).
    const result = await fastify.prisma.dream.updateMany({
      where: { id: dreamId, updatedAt: new Date(body.expectedUpdatedAt) },
      data: { ...data, updatedAt: new Date() },
    })
    if (result.count === 0) {
      const current = await fastify.prisma.dream.findUnique({ where: { id: dreamId } })
      if (!current) {
        throw new NexusError('DREAM_NOT_FOUND', 404, 'Dream not found')
      }
      throw new NexusError(
        'DREAM_CONFLICT',
        409,
        'This dream was modified by another request since you last loaded it',
      )
    }
    dream = await fastify.prisma.dream.findUniqueOrThrow({ where: { id: dreamId } })
  } else {
    dream = await runMutationOrNotFound(() => fastify.prisma.dream.update({ where: { id: dreamId }, data }))
  }

  // Edited content invalidates any previously computed embedding — re-enqueue
  // so it doesn't stay stale forever (same rationale as note-service.ts's
  // update, for FR-19's semantic similarity).
  await enqueueOrLog(fastify, 'generate-embeddings', () =>
    embeddingQueue.add('generate-embeddings', { entityType: 'dream', entityId: dream.id }, RETRY_JOB_OPTIONS),
  )
  await enqueueOrLog(fastify, 'sync-graph-node', () =>
    graphQueue.add('sync-graph-node', { entityType: 'dream', entityId: dream.id, operation: 'upsert' }, RETRY_JOB_OPTIONS),
  )

  return toApiDream(dream)
}

export async function deleteDream(fastify: FastifyInstance, userId: string, dreamId: string): Promise<void> {
  await findOwnedOrThrow(fastify, userId, dreamId)
  await runMutationOrNotFound(() => fastify.prisma.dream.delete({ where: { id: dreamId } }))
  await enqueueOrLog(fastify, 'delete-graph-node', () =>
    graphQueue.add('delete-graph-node', { entityType: 'dream', entityId: dreamId, operation: 'delete' }, RETRY_JOB_OPTIONS),
  )
}
