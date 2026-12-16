import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import type { ExerciseTrackingType } from '@prisma/client'
import type { SyncOperationInput } from '../schemas/sync-schema.js'
import {
  exerciseSyncPayloadSchema,
  workoutExerciseSyncPayloadSchema,
  workoutLogSyncPayloadSchema,
  workoutSetSyncPayloadSchema,
} from '../schemas/training-sync-schema.js'
import { validateSetForTrackingType } from '../lib/workout-set-rules.js'
import {
  isTombstoned,
  recordTombstones,
  tombstoneEntries,
  tombstoneWorkoutLog,
  type TrainingEntityType,
} from '../lib/training-tombstones.js'
import { normalizeName } from './exercise-service.js'

// Story 12.3: the mobile app logs whole sessions offline and keeps editing
// them after a partial sync, so unlike the other sync entities these are
// real upserts *and* deletes, each sent under a per-change idempotency key.
// `fastify` here is always the per-operation transaction client handed in by
// sync-service.ts::processSyncBatch, under that entity's advisory lock.
//
// Failures are thrown as plain Error(code) — the same convention the rest
// of sync-service.ts uses for FORBIDDEN — and mapped by its errorCodeFor.
// The client treats ENTITY_DELETED / PARENT_DELETED as final (it drops the
// row: a server-side delete wins over an offline edit, see
// lib/training-tombstones.ts) and everything else as retryable.

export const TRAINING_SYNC_ERRORS = [
  'PARENT_NOT_FOUND',
  'PARENT_DELETED',
  'ENTITY_DELETED',
  'EXERCISE_IN_USE',
  'EXERCISE_DELETE_NOT_SUPPORTED',
  'EXERCISE_NAME_UNAVAILABLE',
  'INVALID_SET_FOR_EXERCISE',
] as const

export function isTrainingEntityType(entityType: SyncOperationInput['entityType']): boolean {
  return (
    entityType === 'exercise' ||
    entityType === 'workout_log' ||
    entityType === 'workout_exercise' ||
    entityType === 'workout_set'
  )
}

function fail(code: (typeof TRAINING_SYNC_ERRORS)[number] | 'FORBIDDEN'): never {
  throw new Error(code)
}

function assertOwner(ownerId: string | null | undefined, userId: string): void {
  if (ownerId !== undefined && ownerId !== null && ownerId !== userId) {
    fail('FORBIDDEN')
  }
}

function toDate(value: string | null | undefined): Date | null {
  return value ? new Date(value) : null
}

function tx(fastify: FastifyInstance): Prisma.TransactionClient {
  return fastify.prisma as unknown as Prisma.TransactionClient
}

// A row the server deleted must not come back through an offline upsert.
async function assertNotDeleted(
  fastify: FastifyInstance,
  userId: string,
  entityType: TrainingEntityType,
  entityId: string,
): Promise<void> {
  if (await isTombstoned(tx(fastify), userId, entityType, entityId)) {
    fail('ENTITY_DELETED')
  }
}

// Parent absent: deleted server-side (final) or simply not synced yet
// (retryable — it arrives in a later batch).
async function missingParent(
  fastify: FastifyInstance,
  userId: string,
  entityType: TrainingEntityType,
  entityId: string,
): Promise<never> {
  fail(
    (await isTombstoned(tx(fastify), userId, entityType, entityId))
      ? 'PARENT_DELETED'
      : 'PARENT_NOT_FOUND',
  )
}

// The web editor's optimistic concurrency (workout-service.ts::update) keys
// on WorkoutLog.updatedAt — a set checked off on the phone must invalidate
// a web tab's stale copy the same way a web save would.
async function touchWorkoutLog(fastify: FastifyInstance, workoutLogId: string): Promise<void> {
  await fastify.prisma.workoutLog.updateMany({
    where: { id: workoutLogId },
    data: { updatedAt: new Date() },
  })
}

const MAX_NAME_SUFFIX = 20

async function applyExercise(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  if (op.operationType === 'delete') {
    // Past workouts reference exercises (NO ACTION FK); archive instead.
    fail('EXERCISE_DELETE_NOT_SUPPORTED')
  }
  const body = exerciseSyncPayloadSchema.parse(op.payload)
  // FOR UPDATE pairs with the FOR SHARE taken when an entry or set references
  // this exercise: a trackingType change and a new use serialize.
  await fastify.prisma.$queryRaw`SELECT id FROM "Exercise" WHERE id = ${op.entityId} FOR UPDATE`
  const existing = await fastify.prisma.exercise.findUnique({ where: { id: op.entityId } })
  assertOwner(existing?.userId, userId)


  const baseFields = {
    trackingType: body.trackingType,
    restSeconds: body.restSeconds ?? null,
    archivedAt: body.archived ? (existing?.archivedAt ?? new Date()) : null,
    // Absent (older app) = keep what the server has; null clears it.
    ...(body.muscles !== undefined && { muscles: body.muscles ?? Prisma.DbNull }),
    ...(body.coach !== undefined && { coach: body.coach ?? Prisma.DbNull }),
    ...(body.coachNotes !== undefined && { coachNotes: body.coachNotes ?? Prisma.DbNull }),
    ...(body.settings !== undefined && { settings: body.settings ?? Prisma.DbNull }),
  }

  // Name already taken (case/Unicode-insensitive) under another id — e.g.
  // created on the web while the phone was offline. Blocking would strand
  // this exercise and every set logged against it; instead keep both as
  // "Name (2)" and let Mel rename/archive one. Each attempt runs in a
  // savepoint so a unique violation doesn't abort the surrounding sync
  // transaction.
  for (let attempt = 1; attempt <= MAX_NAME_SUFFIX; attempt++) {
    const name = attempt === 1 ? body.name : `${body.name} (${attempt})`
    const fields = { ...baseFields, ...normalizeName(name) }
    try {
      await fastify.prisma.$executeRaw`SAVEPOINT exercise_upsert`
      await fastify.prisma.exercise.upsert({
        where: { id: op.entityId },
        create: { id: op.entityId, userId, ...fields },
        update: fields,
      })
      await fastify.prisma.$executeRaw`RELEASE SAVEPOINT exercise_upsert`
      return
    } catch (err) {
      await fastify.prisma.$executeRaw`ROLLBACK TO SAVEPOINT exercise_upsert`
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) {
        throw err
      }
    }
  }
  fail('EXERCISE_NAME_UNAVAILABLE')
}

async function applyWorkoutLog(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.workoutLog.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)

  if (op.operationType === 'delete') {
    // Idempotent: already gone (e.g. deleted on the web) is success.
    if (existing) {
      await tombstoneWorkoutLog(tx(fastify), userId, op.entityId)
      await fastify.prisma.workoutLog.delete({ where: { id: op.entityId } })
    }
    return
  }

  await assertNotDeleted(fastify, userId, 'workout_log', op.entityId)
  const body = workoutLogSyncPayloadSchema.parse(op.payload)
  const fields = {
    date: new Date(`${body.date}T00:00:00.000Z`),
    name: body.name,
    startedAt: toDate(body.startedAt),
    endedAt: toDate(body.endedAt),
    note: body.note ?? null,
    perceivedEffort: body.perceivedEffort ?? null,
    // Absent (older app) = keep what the server has.
    ...(body.soreness !== undefined && { soreness: body.soreness }),
    ...(body.sorenessNote !== undefined && { sorenessNote: body.sorenessNote || null }),
    ...(body.coachReview !== undefined && { coachReview: body.coachReview ?? Prisma.DbNull }),
  }
  await fastify.prisma.workoutLog.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    // Explicit updatedAt: an unchanged payload must still bump it (CAS).
    update: { ...fields, updatedAt: new Date() },
  })
}

async function applyWorkoutExercise(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.workoutExercise.findUnique({
    where: { id: op.entityId },
    select: { workoutLogId: true, workoutLog: { select: { userId: true } } },
  })
  assertOwner(existing?.workoutLog.userId, userId)

  if (op.operationType === 'delete') {
    if (existing) {
      await tombstoneEntries(tx(fastify), userId, [op.entityId])
      await fastify.prisma.workoutExercise.delete({ where: { id: op.entityId } })
      await touchWorkoutLog(fastify, existing.workoutLogId)
    }
    return
  }

  await assertNotDeleted(fastify, userId, 'workout_exercise', op.entityId)
  const body = workoutExerciseSyncPayloadSchema.parse(op.payload)
  const log = await fastify.prisma.workoutLog.findUnique({
    where: { id: body.workoutLogId },
    select: { userId: true },
  })
  if (!log) {
    await missingParent(fastify, userId, 'workout_log', body.workoutLogId)
  }
  assertOwner(log!.userId, userId)
  // FOR SHARE: see applyExercise.
  const [exercise] = await fastify.prisma.$queryRaw<Array<{ userId: string }>>`
    SELECT "userId" FROM "Exercise" WHERE id = ${body.exerciseId} FOR SHARE`
  if (!exercise) {
    // Exercises are never deleted server-side: it just hasn't synced yet.
    fail('PARENT_NOT_FOUND')
  }
  assertOwner(exercise.userId, userId)

  const fields = {
    workoutLogId: body.workoutLogId,
    exerciseId: body.exerciseId,
    position: body.position,
    note: body.note ?? null,
    ...(body.supersetId !== undefined && { supersetId: body.supersetId }),
    ...(body.restSeconds !== undefined && { restSeconds: body.restSeconds }),
    ...(body.section !== undefined && { section: body.section }),
  }
  await fastify.prisma.workoutExercise.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, ...fields },
    update: fields,
  })
  await touchWorkoutLog(fastify, body.workoutLogId)
  if (existing && existing.workoutLogId !== body.workoutLogId) {
    await touchWorkoutLog(fastify, existing.workoutLogId)
  }
}

async function applyWorkoutSet(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.workoutSet.findUnique({
    where: { id: op.entityId },
    select: {
      workoutExerciseId: true,
      workoutExercise: { select: { workoutLogId: true, workoutLog: { select: { userId: true } } } },
    },
  })
  assertOwner(existing?.workoutExercise.workoutLog.userId, userId)

  if (op.operationType === 'delete') {
    if (existing) {
      await recordTombstones(tx(fastify), userId, [
        { entityType: 'workout_set', entityId: op.entityId },
      ])
      await fastify.prisma.workoutSet.delete({ where: { id: op.entityId } })
      await touchWorkoutLog(fastify, existing.workoutExercise.workoutLogId)
    }
    return
  }

  await assertNotDeleted(fastify, userId, 'workout_set', op.entityId)
  const body = workoutSetSyncPayloadSchema.parse(op.payload)
  const entry = await fastify.prisma.workoutExercise.findUnique({
    where: { id: body.workoutExerciseId },
    select: { workoutLogId: true, exerciseId: true, section: true, workoutLog: { select: { userId: true } } },
  })
  if (!entry) {
    await missingParent(fastify, userId, 'workout_exercise', body.workoutExerciseId)
  }
  assertOwner(entry!.workoutLog.userId, userId)

  // FOR SHARE: the tracking type this set is validated against can't change
  // until commit (see applyExercise / exercise-service.ts::update).
  const [locked] = await fastify.prisma.$queryRaw<Array<{ trackingType: ExerciseTrackingType }>>`
    SELECT "trackingType" FROM "Exercise" WHERE id = ${entry!.exerciseId} FOR SHARE`
  if (!locked) {
    fail('PARENT_NOT_FOUND')
  }
  if (validateSetForTrackingType(body, locked.trackingType, entry!.section)) {
    fail('INVALID_SET_FOR_EXERCISE')
  }

  const fields = {
    workoutExerciseId: body.workoutExerciseId,
    position: body.position,
    reps: body.reps ?? null,
    weightKg: body.weightKg ?? null,
    durationSec: body.durationSec ?? null,
    distanceM: body.distanceM ?? null,
    elevationM: body.elevationM ?? null,
    rpe: body.rpe ?? null,
    // Absent from an older app: what the server has stays.
    ...(body.variant !== undefined && { variant: body.variant }),
    ...(body.holdSec !== undefined && { holdSec: body.holdSec }),
    completedAt: toDate(body.completedAt),
  }
  await fastify.prisma.workoutSet.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, ...fields },
    update: fields,
  })
  await touchWorkoutLog(fastify, entry!.workoutLogId)
  // Moved to another exercise entry (possibly of another workout).
  if (existing && existing.workoutExercise.workoutLogId !== entry!.workoutLogId) {
    await touchWorkoutLog(fastify, existing.workoutExercise.workoutLogId)
  }
}

export async function applyTrainingOperation(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  switch (op.entityType) {
    case 'exercise':
      return applyExercise(fastify, userId, op)
    case 'workout_log':
      return applyWorkoutLog(fastify, userId, op)
    case 'workout_exercise':
      return applyWorkoutExercise(fastify, userId, op)
    case 'workout_set':
      return applyWorkoutSet(fastify, userId, op)
    default:
      throw new Error(`not a training entity: ${op.entityType}`)
  }
}
