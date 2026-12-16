import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import type {
  Exercise as PrismaExercise,
  ExerciseTrackingType,
  WorkoutExercise as PrismaWorkoutExercise,
  WorkoutLog as PrismaWorkoutLog,
  WorkoutSet as PrismaWorkoutSet,
} from '@prisma/client'
import type {
  DashboardWorkout,
  WorkoutCoachReview,
  WorkoutExercise,
  WorkoutLog,
  WorkoutSet,
} from '@nexus/types'
import { randomUUID } from 'node:crypto'
import { NexusError } from '../lib/nexus-error.js'
import {
  isTombstoned,
  recordTombstones,
  tombstoneEntries,
  tombstoneWorkoutLog,
} from '../lib/training-tombstones.js'
import { validateSetForTrackingType } from '../lib/workout-set-rules.js'
import type { CreateWorkoutInput, UpdateWorkoutInput } from '../schemas/workout-schema.js'
import { toApiExercise } from './exercise-service.js'

type WorkoutTree = PrismaWorkoutLog & {
  exercises: Array<PrismaWorkoutExercise & { exercise: PrismaExercise; sets: PrismaWorkoutSet[] }>
}

// Every read returns the full ordered tree: a session is only meaningful
// with its exercises and sets.
const TREE_INCLUDE = {
  exercises: {
    orderBy: { position: 'asc' },
    include: { exercise: true, sets: { orderBy: { position: 'asc' } } },
  },
} satisfies Prisma.WorkoutLogInclude

export function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function parseDateKey(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`)
}

function toIso(date: Date | null): string | null {
  return date ? date.toISOString() : null
}

export function toApiSet(set: PrismaWorkoutSet): WorkoutSet {
  return {
    id: set.id,
    position: set.position,
    reps: set.reps,
    weightKg: set.weightKg,
    durationSec: set.durationSec,
    distanceM: set.distanceM,
    elevationM: set.elevationM,
    rpe: set.rpe,
    variant: set.variant,
    holdSec: set.holdSec,
    completedAt: toIso(set.completedAt),
  }
}

function toApiWorkoutExercise(entry: WorkoutTree['exercises'][number]): WorkoutExercise {
  return {
    id: entry.id,
    position: entry.position,
    note: entry.note,
    supersetId: entry.supersetId,
    restSeconds: entry.restSeconds,
    section: entry.section,
    exercise: toApiExercise(entry.exercise),
    sets: entry.sets.map(toApiSet),
  }
}

function toApiWorkout(workout: WorkoutTree): WorkoutLog {
  return {
    id: workout.id,
    userId: workout.userId,
    date: toDateKey(workout.date),
    name: workout.name,
    startedAt: toIso(workout.startedAt),
    endedAt: toIso(workout.endedAt),
    note: workout.note,
    perceivedEffort: workout.perceivedEffort,
    soreness: workout.soreness,
    // Story 27.1: the watch's, so the phone weighs the session's calories.
    avgHeartRate: workout.avgHeartRate,
    maxHeartRate: workout.maxHeartRate,
    sorenessNote: workout.sorenessNote,
    coachReview: (workout.coachReview as WorkoutCoachReview | null) ?? null,
    exercises: workout.exercises.map(toApiWorkoutExercise),
    createdAt: workout.createdAt.toISOString(),
    updatedAt: workout.updatedAt.toISOString(),
  }
}

async function findOwnedOrThrow(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
): Promise<WorkoutTree> {
  const workout = await fastify.prisma.workoutLog.findFirst({
    where: { id: workoutId, userId },
    include: TREE_INCLUDE,
  })
  if (!workout) {
    throw new NexusError('WORKOUT_NOT_FOUND', 404, 'Workout not found')
  }
  return workout
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'
}

// Every referenced exercise must be in this user's catalog (archived ones
// included — an old session stays editable), and every set must match its
// exercise's trackingType.
async function assertTreeValid(
  tx: Prisma.TransactionClient,
  userId: string,
  workoutId: string,
  exercises: NonNullable<UpdateWorkoutInput['exercises']>,
): Promise<void> {
  // Story 30.2: a client that doesn't say an entry's section keeps it, and
  // its sets are judged by it.
  const stored = await tx.workoutExercise.findMany({
    where: { workoutLogId: workoutId },
    select: { id: true, section: true },
  })
  const sections = new Map(stored.map((entry) => [entry.id, entry.section]))
  const ids = [...new Set(exercises.map((entry) => entry.exerciseId))]
  // FOR SHARE until commit: pairs with exercise-service.ts::update's FOR
  // UPDATE, so an exercise's trackingType can't change between this
  // validation and the sets being written.
  const owned = await tx.$queryRaw<Array<{ id: string; trackingType: ExerciseTrackingType }>>`
    SELECT id, "trackingType" FROM "Exercise" WHERE id = ANY(${ids}) AND "userId" = ${userId} FOR SHARE`
  const trackingTypes = new Map(owned.map((exercise) => [exercise.id, exercise.trackingType]))

  for (const [index, entry] of exercises.entries()) {
    const trackingType = trackingTypes.get(entry.exerciseId)
    if (!trackingType) {
      throw new NexusError(
        'EXERCISE_NOT_FOUND',
        400,
        `exercises[${index}]: exercise not found in your catalog`,
      )
    }
    for (const [setIndex, set] of entry.sets.entries()) {
      const section = entry.section !== undefined ? entry.section : ((entry.id && sections.get(entry.id)) || null)
      const problem = validateSetForTrackingType(set, trackingType, section)
      if (problem) {
        throw new NexusError(
          'INVALID_SET_FOR_EXERCISE',
          400,
          `exercises[${index}].sets[${setIndex}]: ${problem}`,
        )
      }
    }
  }
}

function invalidTreeId(message: string): NexusError {
  return new NexusError('INVALID_TREE_ID', 400, message)
}

// Full-tree replacement that keeps row ids stable when the client sends them
// (see treeSetInputSchema). Rows missing from the new tree are deleted and
// tombstoned; a client-supplied id must either already be that very row or
// be brand new — never another workout's row, and never a deleted one.
async function replaceTree(
  tx: Prisma.TransactionClient,
  userId: string,
  workoutId: string,
  exercises: NonNullable<UpdateWorkoutInput['exercises']>,
): Promise<void> {
  const current = await tx.workoutExercise.findMany({
    where: { workoutLogId: workoutId },
    select: { id: true, sets: { select: { id: true } } },
  })
  const currentEntryIds = new Set(current.map((entry) => entry.id))
  const entryOfSet = new Map(
    current.flatMap((entry) => entry.sets.map((set) => [set.id, entry.id] as const)),
  )

  async function assertFreshId(
    kind: 'workout_exercise' | 'workout_set',
    id: string,
  ): Promise<void> {
    const taken =
      kind === 'workout_exercise'
        ? await tx.workoutExercise.count({ where: { id } })
        : await tx.workoutSet.count({ where: { id } })
    if (taken > 0 || (await isTombstoned(tx, userId, kind, id))) {
      throw invalidTreeId(`${kind} ${id} belongs to another workout or was deleted`)
    }
  }

  const seenIds = new Set<string>()
  const plan = []
  for (const entry of exercises) {
    const entryId = entry.id ?? randomUUID()
    if (seenIds.has(entryId)) {
      throw invalidTreeId(`duplicate id ${entryId}`)
    }
    seenIds.add(entryId)
    if (entry.id && !currentEntryIds.has(entry.id)) {
      await assertFreshId('workout_exercise', entry.id)
    }
    const sets = []
    for (const set of entry.sets) {
      const setId = set.id ?? randomUUID()
      if (seenIds.has(setId)) {
        throw invalidTreeId(`duplicate id ${setId}`)
      }
      seenIds.add(setId)
      if (set.id) {
        const owner = entryOfSet.get(set.id)
        if (owner === undefined) {
          await assertFreshId('workout_set', set.id)
        } else if (owner !== entryId) {
          throw invalidTreeId(`set ${set.id} belongs to another exercise of this workout`)
        }
      }
      sets.push({ ...set, id: setId })
    }
    plan.push({ ...entry, id: entryId, sets })
  }

  const removedEntryIds = current.filter((entry) => !seenIds.has(entry.id)).map((entry) => entry.id)
  const removedSetIds = current
    .filter((entry) => seenIds.has(entry.id))
    .flatMap((entry) => entry.sets.map((set) => set.id))
    .filter((id) => !seenIds.has(id))
  await tombstoneEntries(tx, userId, removedEntryIds)
  await recordTombstones(
    tx,
    userId,
    removedSetIds.map((entityId) => ({ entityType: 'workout_set' as const, entityId })),
  )
  // Sets of removed entries go with them (onDelete: Cascade).
  await tx.workoutExercise.deleteMany({ where: { id: { in: removedEntryIds } } })
  await tx.workoutSet.deleteMany({ where: { id: { in: removedSetIds } } })

  for (const [position, entry] of plan.entries()) {
    const entryFields = {
      exerciseId: entry.exerciseId,
      position,
      note: entry.note ?? null,
      ...(entry.section !== undefined && { section: entry.section }),
    }
    await tx.workoutExercise.upsert({
      where: { id: entry.id },
      create: { id: entry.id, workoutLogId: workoutId, ...entryFields },
      update: entryFields,
    })
    for (const [setPosition, set] of entry.sets.entries()) {
      const setFields = {
        position: setPosition,
        reps: set.reps ?? null,
        weightKg: set.weightKg ?? null,
        durationSec: set.durationSec ?? null,
        distanceM: set.distanceM ?? null,
        elevationM: set.elevationM ?? null,
        rpe: set.rpe ?? null,
        ...(set.variant !== undefined && { variant: set.variant }),
        ...(set.holdSec !== undefined && { holdSec: set.holdSec }),
        completedAt: set.completedAt ? new Date(set.completedAt) : null,
      }
      await tx.workoutSet.upsert({
        where: { id: set.id },
        create: { id: set.id, workoutExerciseId: entry.id, ...setFields },
        update: setFields,
      })
    }
  }
}

export async function create(
  fastify: FastifyInstance,
  userId: string,
  body: CreateWorkoutInput,
): Promise<WorkoutLog> {
  const workout = await fastify.prisma.workoutLog.create({
    data: {
      userId,
      date: parseDateKey(body.date),
      name: body.name,
      startedAt: body.startedAt ? new Date(body.startedAt) : null,
    },
    include: TREE_INCLUDE,
  })
  return toApiWorkout(workout)
}

export async function list(fastify: FastifyInstance, userId: string): Promise<WorkoutLog[]> {
  const workouts = await fastify.prisma.workoutLog.findMany({
    where: { userId },
    include: TREE_INCLUDE,
    // createdAt breaks ties so two sessions on the same day list stably.
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
  })
  return workouts.map(toApiWorkout)
}

// Dashboard (FR-13): sessions on `date` that actually happened — at least
// one completed set. A session only pre-filled by "Refaire" and never
// started is not a workout yet.
export async function listForDashboard(
  fastify: FastifyInstance,
  userId: string,
  date: string,
): Promise<DashboardWorkout[]> {
  const workouts = await fastify.prisma.workoutLog.findMany({
    where: { userId, date: parseDateKey(date) },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      name: true,
      exercises: {
        select: { _count: { select: { sets: { where: { completedAt: { not: null } } } } } },
      },
    },
  })
  return workouts
    .map((workout) => ({
      id: workout.id,
      name: workout.name,
      // Only exercises actually started: a "Refaire" pre-fill can list
      // exercises that were skipped.
      exerciseCount: workout.exercises.filter((entry) => entry._count.sets > 0).length,
      completedSetCount: workout.exercises.reduce((total, entry) => total + entry._count.sets, 0),
    }))
    .filter((workout) => workout.completedSetCount > 0)
}

export async function get(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
): Promise<WorkoutLog> {
  const workout = await findOwnedOrThrow(fastify, userId, workoutId)
  return toApiWorkout(workout)
}

// `exercises`, when provided, is the full authoritative tree for the workout
// — replaced wholesale (delete + recreate, positions = array order) rather
// than diffed, since clients always submit the complete tree, never a
// partial patch. Mobile's offline path writes fine-grained sync entities
// instead (Story 12.3).
export async function update(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
  body: UpdateWorkoutInput,
): Promise<WorkoutLog> {
  await findOwnedOrThrow(fastify, userId, workoutId)

  try {
    await fastify.prisma.$transaction(
      async (tx) => {
        const data = {
          ...(body.name !== undefined && { name: body.name }),
          ...(body.date !== undefined && { date: parseDateKey(body.date) }),
          ...(body.startedAt !== undefined && {
            startedAt: body.startedAt ? new Date(body.startedAt) : null,
          }),
          ...(body.endedAt !== undefined && {
            endedAt: body.endedAt ? new Date(body.endedAt) : null,
          }),
          ...(body.note !== undefined && { note: body.note }),
          ...(body.perceivedEffort !== undefined && { perceivedEffort: body.perceivedEffort }),
          ...(body.soreness !== undefined && { soreness: body.soreness }),
          ...(body.sorenessNote !== undefined && { sorenessNote: body.sorenessNote || null }),
        }

        // Validate before any write so a rejected tree leaves the workout
        // untouched (the transaction would roll back anyway, but failing
        // before the CAS keeps a 400 from ever looking like a 409).
        if (body.exercises !== undefined) {
          await assertTreeValid(tx, userId, workoutId, body.exercises)
        }

        // Optimistic concurrency: a client-supplied `expectedUpdatedAt` turns
        // this into a compare-and-swap — `updateMany`'s `where` (unlike the
        // singular `update`) can carry extra columns beyond the unique key, so
        // the write only takes effect if the row still has exactly the
        // `updatedAt` the client last read. Closes the last-writer-wins race
        // deferred-work.md flagged for the web workout editor (two
        // near-simultaneous tree edits silently dropping one).
        // Omitting the field preserves the prior unconditional-update
        // behavior for any caller not yet opted in.
        if (body.expectedUpdatedAt !== undefined) {
          // `data` is legitimately empty whenever a request only touches
          // the exercise tree (an editor saving sets never sends name/date)
          // — Prisma silently no-ops `updateMany` on a fully empty
          // `data` object (never even issues the UPDATE, `count` comes back 0
          // unconditionally), which would make every exercises-only write
          // falsely report a conflict. Forcing `updatedAt` into `data`
          // explicitly guarantees there's always something to SET.
          const result = await tx.workoutLog.updateMany({
            where: { id: workoutId, updatedAt: new Date(body.expectedUpdatedAt) },
            data: { ...data, updatedAt: new Date() },
          })
          if (result.count === 0) {
            const current = await tx.workoutLog.findUnique({ where: { id: workoutId } })
            if (!current) {
              throw new NexusError('WORKOUT_NOT_FOUND', 404, 'Workout not found')
            }
            throw new NexusError(
              'WORKOUT_CONFLICT',
              409,
              'This workout was modified by another request since you last loaded it',
            )
          }
        } else {
          // Same forced `updatedAt` as the CAS branch: with an exercises-only
          // body `data` is empty and Prisma would skip the UPDATE — leaving
          // updatedAt stale (a later CAS couldn't see this change) and taking
          // no row lock (two concurrent tree replacements could each
          // deleteMany before the other commits, merging both trees).
          await tx.workoutLog.update({
            where: { id: workoutId },
            data: { ...data, updatedAt: new Date() },
          })
        }

        // Checked after the write, on the locked row: a stop-the-stopwatch
        // PUT sends only endedAt, so the stored startedAt must count too.
        const times = await tx.workoutLog.findUniqueOrThrow({
          where: { id: workoutId },
          select: { startedAt: true, endedAt: true },
        })
        if (times.startedAt && times.endedAt && times.endedAt < times.startedAt) {
          throw new NexusError('INVALID_SESSION_TIMES', 400, 'endedAt must not be before startedAt')
        }

        if (body.exercises !== undefined) {
          await replaceTree(tx, userId, workoutId, body.exercises)
        }
      },
      // Up to 50 exercises × 50 sets of nested creates: well past Prisma's 5 s
      // interactive-transaction default on a slow disk.
      { timeout: 15_000 },
    )
  } catch (err) {
    if (isRecordNotFound(err)) {
      throw new NexusError('WORKOUT_NOT_FOUND', 404, 'Workout not found')
    }
    throw err
  }

  return get(fastify, userId, workoutId)
}

export async function deleteWorkout(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
): Promise<void> {
  await findOwnedOrThrow(fastify, userId, workoutId)
  try {
    // The DB cascade removes the tree silently: tombstone every row first so
    // the phone's pending edits of it are dropped, not resurrected.
    await fastify.prisma.$transaction(async (tx) => {
      await tombstoneWorkoutLog(tx, userId, workoutId)
      await tx.workoutLog.delete({ where: { id: workoutId } })
    })
  } catch (err) {
    if (isRecordNotFound(err)) {
      throw new NexusError('WORKOUT_NOT_FOUND', 404, 'Workout not found')
    }
    throw err
  }
}
