import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import type { SyncResult } from '@nexus/types'
import { z } from 'zod'
import { createNoteSchema } from '../schemas/note-schema.js'
import { applyChoice } from './note-genre-service.js'
import { applyPhoneSort } from './sort-service.js'
import { createDreamSchema } from '../schemas/dream-schema.js'
import { logHabitSchema } from '../schemas/habit-schema.js'
import { tagNote } from './ai/tagger-service.js'
import { AI_RETRY_JOB_OPTIONS, RETRY_JOB_OPTIONS, embeddingQueue, graphQueue, transcriptionQueue, sortQueue } from '../workers/queue-registry.js'
import { UPLOADS_DIR } from '../lib/audio-uploads.js'
import type { SyncOperationInput } from '../schemas/sync-schema.js'
import { TRAINING_SYNC_ERRORS, applyTrainingOperation, isTrainingEntityType } from './training-sync.js'
import { applyGenericOperation, isGenericEntityType } from './generic-sync.js'

// Training (Epic 12) and local-first (Epic 26) rows, habit logs included
// since they joined that engine: per-change keys, so a recorded failure is
// retried rather than answered from the ledger (none of their handlers has a
// side effect outside the transaction).
function isVersionedEntityType(entityType: SyncOperationInput['entityType']): boolean {
  return isTrainingEntityType(entityType) || isGenericEntityType(entityType) || entityType === 'habit_log'
}

// Story 3.3 AC4: a note recorded offline as voice arrives here instead of
// the normal `createNoteSchema` shape — same convention `notesApi.transcribe`
// / routes/ai/transcribe.ts already use for the online path (a placeholder
// Note with `pendingTranscription: true`, plus a queued transcribe-audio job).
// `audioExtension` is client-controlled and gets concatenated straight into
// a filesystem path (join(UPLOADS_DIR, `${entityId}${audioExtension}`)) —
// an allowlist, not just a length bound, is required or a value like
// `/../../evil.js` would let a request write an arbitrary file outside
// UPLOADS_DIR with arbitrary (base64-decoded) content.
const audioExtensionSchema = z.enum(['.m4a', '.webm', '.3gp', '.mp4', '.caf', '.wav'])

// Mel, 2026-10-05 — Mel's decision on a note in Esprit, sent with it.
const noteChoiceSchema = z.object({
  importance: z.enum(['high', 'normal', 'app']).optional(),
  genreId: z.string().uuid().optional(),
  newGenreName: z.string().trim().min(1).max(40).optional(),
  // Mel, 2026-10-10: archived (true) or back in the list (false).
  archived: z.boolean().optional(),
})

const voiceNotePayloadSchema = z.object({
  pendingTranscription: z.literal(true),
  audioBase64: z.string().min(1),
  audioExtension: audioExtensionSchema,
  // Mel, 2026-09-26: the phone's own transcript of a dictation made away from
  // the PC — the note's content until Gemini's replaces it.
  content: z.string().max(10000).optional(),
})

// Mel, 2026-10-12 — a note written away from the PC is dated when it was
// said, not when it arrived: the sort reads « demain » from it (an evening
// examen sent the next morning planned the wrong day). A phone clock in the
// future or a date older than this is ignored (arrival time instead).
const PHONE_DATE_MAX_AGE_MS = 60 * 86_400_000
// A phone clock a little ahead still counts (brought back to now).
const PHONE_CLOCK_SKEW_MS = 5 * 60_000

export function phoneCreatedAt(payload: unknown, now = new Date()): Date | undefined {
  const raw = (payload as { createdAt?: unknown } | null)?.createdAt
  if (typeof raw !== 'string') return undefined
  const time = new Date(raw).getTime()
  if (Number.isNaN(time)) return undefined
  if (time > now.getTime() + PHONE_CLOCK_SKEW_MS || time < now.getTime() - PHONE_DATE_MAX_AGE_MS) return undefined
  return new Date(Math.min(time, now.getTime()))
}

// Mel, 2026-10-12 — a note deleted then put back by « Annuler » was sorted
// already: not sorted again (its tasks are still there). A note sorted on
// the phone (sortedHere) is filed by applyPhoneSort instead.
function restoredSortedAt(payload: unknown): { sortedAt?: Date } {
  const sent = payload as { sortedAt?: unknown; sortedHere?: unknown } | null
  if (!sent || sent.sortedHere || typeof sent.sortedAt !== 'string') return {}
  const at = new Date(sent.sortedAt)
  return Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 5 * 60_000 ? {} : { sortedAt: at }
}

function phoneCreatedAtField(payload: unknown): { createdAt?: Date } {
  const createdAt = phoneCreatedAt(payload)
  return createdAt ? { createdAt } : {}
}

function parseDateKey(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`)
}

// A stale write (an older clientTimestamp than what's already applied for
// this entity) is still acknowledged as `success: true` — AC3's "later
// clientTimestamp wins" means the earlier one is silently superseded, not
// treated as a client-visible failure.
async function isStale(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<boolean> {
  const latest = await fastify.prisma.syncOperation.findFirst({
    where: { userId, entityType: op.entityType, entityId: op.entityId, success: true },
    orderBy: { clientTimestamp: 'desc' },
  })
  return latest !== null && latest.clientTimestamp > new Date(op.clientTimestamp)
}

// Closes the TOCTOU deferred-work.md flagged for Epic 10's review: isStale()
// (read) and applyOperation()'s upsert (write) are two separate statements,
// so two genuinely concurrent sync requests for the *same* entity (two
// devices syncing at once — same-device concurrency is already excluded by
// the mobile client's own `isSyncing` flag in sync-executor.ts) could both
// read "not stale" before either had written, and the earlier clientTimestamp
// could win the actual last-write-wins race despite AC3.
//
// A Postgres transaction-scoped advisory lock (released automatically at
// commit/rollback, no separate unlock call needed) serializes the
// read-then-write per (userId, entityType, entityId) — the second concurrent
// transaction blocks here until the first commits its write, so it always
// re-reads a state that already reflects it. Scoped to a single entity
// (not a table-wide/serializable transaction) so unrelated entities in the
// same or other batches are never blocked or spuriously aborted by it.
// `hashtextextended(text, seed)` (not the single-arg `hashtext`) keeps the
// lock keyspace wide enough that two different (userId, entityId) strings
// hashing to the same bigint is astronomically unlikely to matter here.
//
// Two concurrent batches that each touch the same *pair* of entities in
// opposite order could in principle deadlock on these locks; Postgres's
// regular deadlock detector covers advisory locks too, so that surfaces as
// one of the two operations failing with an ordinary thrown error (caught
// per-operation below, reported as INTERNAL_ERROR, retried by the client on
// its next reconnect) rather than as a hang or silent corruption. Given two
// real concurrent multi-device syncs are already the near-zero-probability
// case this whole fix exists for (see this function's own comment above),
// not worth the added complexity of a canonical lock ordering.
async function withEntityLock<T>(
  tx: Prisma.TransactionClient,
  userId: string,
  op: SyncOperationInput,
  fn: () => Promise<T>,
): Promise<T> {
  const lockKey = `${userId}:${op.entityType}:${op.entityId}`
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`
  return fn()
}

// Client-generated ids are UUIDv4s from the same space every other entity in
// this app uses — a collision with another user's record is astronomically
// unlikely, but an upsert-by-id must never silently take over someone else's
// row if it somehow happened.
async function assertNotOwnedByAnotherUser(
  existingUserId: string | null | undefined,
  userId: string,
): Promise<void> {
  if (existingUserId !== undefined && existingUserId !== null && existingUserId !== userId) {
    throw new Error('FORBIDDEN')
  }
}

async function applyVoiceNote(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
  body: z.infer<typeof voiceNotePayloadSchema>,
): Promise<void> {
  const existing = await fastify.prisma.note.findUnique({ where: { id: op.entityId }, select: { userId: true } })
  await assertNotOwnedByAnotherUser(existing?.userId, userId)
  const createdHere = existing === null

  // Same placeholder shape as routes/ai/transcribe.ts's online path — an
  // empty `content` (not null: the column isn't nullable) flagged
  // `pendingTranscription` until the transcribe-audio job fills it in.
  await fastify.prisma.note.upsert({
    where: { id: op.entityId },
    create: {
      id: op.entityId,
      userId,
      content: body.content?.trim() ?? '',
      tags: [],
      language: null,
      pendingTranscription: true,
      ...phoneCreatedAtField(op.payload),
    },
    update: {},
  })
  // Mel, 2026-10-12: a dictation for the app (Vent…) says so from the start.
  const choice = noteChoiceSchema.safeParse((op.payload as { choice?: unknown } | null)?.choice)
  if (choice.success) await applyChoice(fastify.prisma as never, userId, op.entityId, choice.data)

  const audioPath = join(UPLOADS_DIR, `${op.entityId}${body.audioExtension}`)
  try {
    await mkdir(UPLOADS_DIR, { recursive: true })
    await writeFile(audioPath, Buffer.from(body.audioBase64, 'base64'))
    await transcriptionQueue.add('transcribe-audio', { noteId: op.entityId, audioPath, userId }, RETRY_JOB_OPTIONS)
  } catch (err) {
    // Same failure-cleanup contract as routes/ai/transcribe.ts: don't leave
    // a placeholder Note stuck at pendingTranscription: true forever with no
    // job ever going to process it. Only delete a Note this call created —
    // a reused, already in-flight Note must survive so a legitimate retry
    // can still succeed.
    if (createdHere) {
      await fastify.prisma.note.delete({ where: { id: op.entityId } }).catch(() => undefined)
    }
    await unlink(audioPath).catch(() => undefined)
    throw err
  }
}

// Story 26.6: a note or dream deleted on the phone — as note-service.ts /
// dream-service.ts::delete (the row, then its graph node). Idempotent.
async function deleteEntry(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
  entityType: 'note' | 'dream',
): Promise<void> {
  const existing =
    entityType === 'note'
      ? await fastify.prisma.note.findUnique({ where: { id: op.entityId }, select: { userId: true } })
      : await fastify.prisma.dream.findUnique({ where: { id: op.entityId }, select: { userId: true } })
  await assertNotOwnedByAnotherUser(existing?.userId, userId)
  if (!existing) return
  if (entityType === 'note') await fastify.prisma.note.delete({ where: { id: op.entityId } })
  else await fastify.prisma.dream.delete({ where: { id: op.entityId } })
  await graphQueue.add(
    'delete-graph-node',
    { entityType, entityId: op.entityId, operation: 'delete' },
    RETRY_JOB_OPTIONS,
  )
}

async function applyNote(fastify: FastifyInstance, userId: string, op: SyncOperationInput): Promise<void> {
  if (op.operationType === 'delete') return deleteEntry(fastify, userId, op, 'note')
  const voiceNote = voiceNotePayloadSchema.safeParse(op.payload)
  if (voiceNote.success) {
    return applyVoiceNote(fastify, userId, op, voiceNote.data)
  }

  const body = createNoteSchema.parse(op.payload)
  const choice = noteChoiceSchema.safeParse((op.payload as { choice?: unknown } | null)?.choice)
  const existing = await fastify.prisma.note.findUnique({
    where: { id: op.entityId },
    select: { userId: true, content: true },
  })
  await assertNotOwnedByAnotherUser(existing?.userId, userId)

  // Mel, 2026-10-17 — a fiche the phone wrote or completed (Gemini, the PC
  // away): the notes it sums up.
  const sources = noteSourcesSchema.safeParse((op.payload as { sourceIds?: unknown } | null)?.sourceIds)
  const sourceIds = sources.success ? { sourceIds: sources.data } : {}

  // Mel, 2026-10-05 — only Mel's choice changed (a star, a genre): no
  // re-tagging, embedding (a Gemini call), graph or sort for the same text.
  if (existing && existing.content === body.content) {
    if (sources.success) await fastify.prisma.note.update({ where: { id: op.entityId }, data: sourceIds })
    if (choice.success) await applyChoice(fastify.prisma as never, userId, op.entityId, choice.data)
    await filePhoneSort(fastify, userId, op)
    await fileClassifiedHere(fastify, userId, op)
    return
  }

  const { language, tags } = tagNote(body.content)
  await fastify.prisma.note.upsert({
    where: { id: op.entityId },
    create: {
      id: op.entityId,
      userId,
      content: body.content,
      language,
      tags,
      ...sourceIds,
      ...phoneCreatedAtField(op.payload),
      ...restoredSortedAt(op.payload),
    },
    update: { content: body.content, language, tags, ...sourceIds },
  })

  if (choice.success) await applyChoice(fastify.prisma as never, userId, op.entityId, choice.data)

  await embeddingQueue.add('generate-embeddings', { entityType: 'note', entityId: op.entityId }, RETRY_JOB_OPTIONS)
  await graphQueue.add(
    'sync-graph-node',
    { entityType: 'note', entityId: op.entityId, operation: 'upsert' },
    RETRY_JOB_OPTIONS,
  )
  await filePhoneSort(fastify, userId, op)
  await fileClassifiedHere(fastify, userId, op)
  // Story 17.2: a note written offline is sorted once it reaches the PC
  // (sortedAt makes a later edit through sync a no-op — and a note the
  // phone sorted already).
  await sortQueue.add('sort-note', { noteId: op.entityId }, AI_RETRY_JOB_OPTIONS)
}

const noteSourcesSchema = z.array(z.string().uuid()).max(500)

// Mel, 2026-10-12 — a note the phone filed in Esprit itself (Gemini, the
// PC away): its importance, genre or the genres it hesitates between, kept
// as the phone said unless the PC filed it already. Only Mel's own genres;
// an importance Mel chose stays.
const classifiedHereSchema = z.object({
  importance: z.enum(['high', 'normal', 'app']),
  genreId: z.string().uuid().nullable(),
  options: z.array(z.string().uuid()).max(8),
})

async function fileClassifiedHere(fastify: FastifyInstance, userId: string, op: SyncOperationInput): Promise<void> {
  const sent = classifiedHereSchema.safeParse((op.payload as { classifiedHere?: unknown } | null)?.classifiedHere)
  if (!sent.success) return
  const note = await fastify.prisma.note.findUnique({
    where: { id: op.entityId },
    select: { userId: true, classifiedAt: true, importance: true, importanceBy: true },
  })
  if (!note || note.userId !== userId || note.classifiedAt) return
  const wanted = [sent.data.genreId, ...sent.data.options].filter((id): id is string => Boolean(id))
  const own = new Set(
    (await fastify.prisma.noteGenre.findMany({ where: { userId, id: { in: wanted } }, select: { id: true } })).map(
      (genre) => genre.id,
    ),
  )
  const genreId = sent.data.genreId && own.has(sent.data.genreId) ? sent.data.genreId : null
  const options = sent.data.options.filter((id) => own.has(id))
  const mel = note.importanceBy === 'mel'
  await fastify.prisma.note.update({
    where: { id: op.entityId },
    data: {
      importance: mel ? note.importance : sent.data.importance,
      importanceBy: mel ? 'mel' : 'ai',
      genreId,
      classifiedAt: new Date(),
      genreProposal: options.length > 0 ? { options } : Prisma.DbNull,
    },
  })
}

// Mel, 2026-10-12 — a note the phone sorted itself (Gemini, the PC away):
// filed here with the phone's result and ids, never asked of a model again.
async function filePhoneSort(fastify: FastifyInstance, userId: string, op: SyncOperationInput): Promise<void> {
  const sent = (op.payload as { sortedHere?: { result?: unknown; ids?: unknown } } | null)?.sortedHere
  if (!sent || typeof sent !== 'object') return
  const note = await fastify.prisma.note.findUnique({
    where: { id: op.entityId },
    select: { userId: true, createdAt: true, sortedAt: true, pendingTranscription: true },
  })
  if (!note || note.userId !== userId || note.sortedAt || note.pendingTranscription) return
  // Already inside the sync batch's transaction (processSyncBatch).
  await applyPhoneSort(fastify.prisma as never, userId, op.entityId, note.createdAt, {
    result: sent.result,
    ids: sent.ids,
  })
}

async function applyDream(fastify: FastifyInstance, userId: string, op: SyncOperationInput): Promise<void> {
  if (op.operationType === 'delete') return deleteEntry(fastify, userId, op, 'dream')
  const body = createDreamSchema.parse(op.payload)
  const existing = await fastify.prisma.dream.findUnique({ where: { id: op.entityId }, select: { userId: true } })
  await assertNotOwnedByAnotherUser(existing?.userId, userId)

  await fastify.prisma.dream.upsert({
    where: { id: op.entityId },
    create: {
      id: op.entityId,
      userId,
      title: body.title ?? null,
      narrative: body.narrative,
      emotions: body.emotions,
      symbols: body.symbols,
      clarityRating: body.clarityRating ?? null,
    },
    update: {
      title: body.title ?? null,
      narrative: body.narrative,
      emotions: body.emotions,
      symbols: body.symbols,
      clarityRating: body.clarityRating ?? null,
    },
  })

  await embeddingQueue.add('generate-embeddings', { entityType: 'dream', entityId: op.entityId }, RETRY_JOB_OPTIONS)
  await graphQueue.add(
    'sync-graph-node',
    { entityType: 'dream', entityId: op.entityId, operation: 'upsert' },
    RETRY_JOB_OPTIONS,
  )
}

const habitLogPayloadSchema = logHabitSchema.extend({ habitId: z.string().uuid() })

async function applyHabitLog(fastify: FastifyInstance, userId: string, op: SyncOperationInput): Promise<void> {
  const body = habitLogPayloadSchema.parse(op.payload)
  const habit = await fastify.prisma.habit.findFirst({ where: { id: body.habitId, userId }, select: { id: true } })
  if (!habit) {
    throw new Error('FORBIDDEN')
  }

  // Uniqueness is (habitId, date), not the client's local id — two offline
  // check-ins for the same day (e.g. a retried request with a fresh local
  // id) must collapse to one server row rather than violate the constraint.
  await fastify.prisma.habitLog.upsert({
    where: { habitId_date: { habitId: body.habitId, date: parseDateKey(body.date) } },
    create: { habitId: body.habitId, userId, date: parseDateKey(body.date), completed: body.completed },
    update: { completed: body.completed },
  })
}




async function applyOperation(fastify: FastifyInstance, userId: string, op: SyncOperationInput): Promise<void> {
  switch (op.entityType) {
    case 'note':
      return applyNote(fastify, userId, op)
    case 'dream':
      return applyDream(fastify, userId, op)
    case 'habit_log':
      return applyHabitLog(fastify, userId, op)
    case 'meal_entry':
    case 'event':
    case 'prune_keep':
    case 'energy_rating':
    case 'journal_entry':
    // Mel, 2026-10-12: Esprit's genres, edited on the phone too.
    case 'note_genre':
    // Story 31.1: the journey's ledger.
    case 'xp_event':
    // Story 31.4: the week's accepted quest.
    case 'weekly_quest':
    // Story 31.5: the week's chapter.
    case 'chapter':
      return applyGenericOperation(fastify, userId, op)
    case 'person':
    case 'mention':
    case 'weight_log':
      return applyGenericOperation(fastify, userId, op)
    case 'exercise':
    case 'workout_log':
    case 'workout_exercise':
    case 'workout_set':
      return applyTrainingOperation(fastify, userId, op)
    case 'habit':
    case 'event_category':
    case 'event_completion':
    case 'recipe':
    case 'recipe_draft':
    case 'favorite_food':
    case 'task':
    case 'place':
    case 'fact':
    case 'card':
    case 'job_application':
    case 'job_interview':
    case 'battle':
    case 'examen_log':
    case 'practice_learning':
    case 'lesson_read':
      return applyGenericOperation(fastify, userId, op)
  }
}

function errorCodeFor(err: unknown): string {
  if (err instanceof z.ZodError) {
    return 'VALIDATION_ERROR'
  }
  if (err instanceof Error && err.message === 'FORBIDDEN') {
    return 'FORBIDDEN'
  }
  if (err instanceof Error && (TRAINING_SYNC_ERRORS as readonly string[]).includes(err.message)) {
    return err.message
  }
  return 'INTERNAL_ERROR'
}

// Records the outcome in the idempotency ledger and returns the matching
// SyncResult. If a concurrent request (e.g. the client's own retry racing
// its earlier attempt after a slow response) already inserted a row for
// this idempotencyKey, `create` hits the column's unique constraint —
// defer to whatever that request stored instead of throwing and taking
// down every other operation still left in this batch's loop.
async function recordOutcome(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
  success: boolean,
  errorCode?: string,
): Promise<SyncResult> {
  try {
    await fastify.prisma.syncOperation.create({
      data: {
        userId,
        idempotencyKey: op.idempotencyKey,
        operationType: op.operationType,
        entityType: op.entityType,
        entityId: op.entityId,
        payload: op.payload as Prisma.InputJsonValue,
        clientTimestamp: new Date(op.clientTimestamp),
        success,
        ...(errorCode ? { error: errorCode } : {}),
      },
    })
    return { idempotencyKey: op.idempotencyKey, success, ...(errorCode ? { error: errorCode } : {}) }
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      let existing = await fastify.prisma.syncOperation.findUniqueOrThrow({
        where: { idempotencyKey: op.idempotencyKey },
      })
      // A replayed training failure (see processSyncBatch) that fails again:
      // report *this* attempt's reason, not the first one's.
      if (!success && !existing.success && existing.userId === userId && errorCode && existing.error !== errorCode) {
        existing = await fastify.prisma.syncOperation.update({
          where: { idempotencyKey: op.idempotencyKey },
          data: { error: errorCode },
        })
      }
      return {
        idempotencyKey: op.idempotencyKey,
        success: existing.success,
        ...(existing.error ? { error: existing.error } : {}),
      }
    }
    throw err
  }
}

export async function processSyncBatch(
  fastify: FastifyInstance,
  userId: string,
  operations: SyncOperationInput[],
): Promise<SyncResult[]> {
  const results: SyncResult[] = []

  for (const op of operations) {
    // AC2 fast path: a repeated idempotencyKey short-circuits to the stored
    // result without ever acquiring this entity's lock/transaction below —
    // this is by far the common case (a client resending a key it already
    // knows was recorded) and skipping the lock for it keeps the batch loop
    // cheap. It is *not* the only place this is checked — see the re-check
    // inside the transaction below for why one check here isn't sufficient
    // on its own.
    const existingOp = await fastify.prisma.syncOperation.findUnique({ where: { idempotencyKey: op.idempotencyKey } })
    // Story 12.3: for the training entities only, a recorded *failure* is not
    // final — the phone keeps the row pending and resends the same key, and a
    // transient failure (a child synced before its parent: PARENT_NOT_FOUND)
    // must actually be retried. Legacy entity types keep answering from the
    // ledger: their handlers have side effects a transaction rollback can't
    // undo (voice-note file writes, BullMQ enqueues), so replaying them could
    // duplicate work (deferred-work.md).
    const replayFailure = existingOp !== null && !existingOp.success && isVersionedEntityType(op.entityType)
    if (existingOp && !replayFailure) {
      results.push({ idempotencyKey: op.idempotencyKey, success: existingOp.success, ...(existingOp.error ? { error: existingOp.error } : {}) })
      continue
    }

    try {
      // Story 10.2's own read (isStale) and write (applyOperation's upsert)
      // — PLUS the idempotencyKey re-check and the ledger write
      // (recordOutcome) that both isStale() and the fast path above depend
      // on — all run inside one transaction, guarded by withEntityLock.
      //
      // Two things the *fast path* above cannot catch on its own, both
      // closed by redoing the same check here, inside the lock:
      //  1. Deferred-work.md (Story 3.3 review): "no dedup on
      //     applyVoiceNote — a legitimate retry after a lost ACK could
      //     enqueue a second transcription job." A retry that reuses the
      //     same idempotencyKey and races the original request (rather
      //     than arriving strictly after it) could pass the fast-path check
      //     before the original's ledger row was ever written. Serialized
      //     by the same entity lock as the original (same entityId), the
      //     retry now blocks until the original commits, then finds its
      //     ledger row here and returns it instead of calling
      //     applyOperation a second time.
      //  2. Deferred-work.md (Epic 10 review): recording the outcome
      //     *outside* this transaction (an earlier version of this fix did
      //     exactly that) leaves isStale() itself racy — the entity write
      //     would be lock-protected, but the ledger row isStale() depends
      //     on wouldn't exist yet when a second, concurrent request for the
      //     same entity is unblocked and runs its own isStale(), so it
      //     could still read "latest = null" and wrongly consider itself
      //     not stale. Folding recordOutcome into the same locked
      //     transaction closes that gap too: the *next* transaction to
      //     acquire this entity's lock is guaranteed to see the previous
      //     one's ledger row.
      //
      // `txFastify` only needs to satisfy applyOperation's/isStale's/
      // recordOutcome's `fastify.prisma.*` calls; nothing else on the real
      // FastifyInstance is used by any of them.
      const outcome = await fastify.prisma.$transaction(
        (tx) =>
          withEntityLock(tx, userId, op, async () => {
            const txFastify = { prisma: tx } as unknown as FastifyInstance

            const raced = await tx.syncOperation.findUnique({ where: { idempotencyKey: op.idempotencyKey } })
            if (raced && !raced.success && isVersionedEntityType(op.entityType)) {
              // Clear the previous failed attempt so this retry's outcome can
              // take its key (unique column). A re-failure rolls this back
              // and recordOutcome refreshes the stored error instead.
              await tx.syncOperation.deleteMany({
                where: { idempotencyKey: op.idempotencyKey, userId, success: false },
              })
            } else if (raced) {
              return {
                idempotencyKey: op.idempotencyKey,
                success: raced.success,
                ...(raced.error ? { error: raced.error } : {}),
              }
            }

            const stale = await isStale(txFastify, userId, op)
            if (!stale) {
              await applyOperation(txFastify, userId, op)
            }
            return recordOutcome(txFastify, userId, op, true)
          }),
        // Generous but bounded — applyVoiceNote's file write + BullMQ enqueue
        // run inside this transaction too (same call graph as before this
        // change), and the default 5s Prisma interactive-transaction timeout
        // left too little headroom under load once the advisory lock can
        // also make a transaction wait on another one to finish.
        { timeout: 10_000 },
      )
      results.push(outcome)
    } catch (err) {
      const errorCode = errorCodeFor(err)
      // AC4: one bad operation in a batch must not fail its siblings — the
      // failure is recorded and reported per-operation, batch processing continues.
      fastify.log.error({ err, idempotencyKey: op.idempotencyKey, entityType: op.entityType }, 'sync operation failed')
      results.push(await recordOutcome(fastify, userId, op, false, errorCode))
    }
  }

  return results
}
