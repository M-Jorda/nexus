import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import type { Exercise as PrismaExercise } from '@prisma/client'
import type {
  Exercise,
  ExerciseCoach,
  ExerciseCoachNote,
  ExerciseMuscles,
  ExerciseProgress,
  ExerciseTrackingType,
} from '@nexus/types'
import { excludedFromProgress, normalizeExerciseSettings } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import { EXERCISE_CATALOG } from '../lib/exercise-catalog.js'
import { buildProgress, metricFor } from '../lib/progression.js'
import type { CreateExerciseInput, UpdateExerciseInput } from '../schemas/exercise-schema.js'
import { toApiSet, toDateKey } from './workout-service.js'

export function toApiExercise(exercise: PrismaExercise): Exercise {
  return {
    id: exercise.id,
    name: exercise.name,
    trackingType: exercise.trackingType as ExerciseTrackingType,
    restSeconds: exercise.restSeconds,
    isSeeded: exercise.isSeeded,
    archived: exercise.archivedAt !== null,
    muscles: (exercise.muscles as ExerciseMuscles | null) ?? null,
    coach: (exercise.coach as ExerciseCoach | null) ?? null,
    coachNotes: (exercise.coachNotes as ExerciseCoachNote[] | null) ?? null,
    settings: normalizeExerciseSettings(exercise.settings),
    createdAt: exercise.createdAt.toISOString(),
    updatedAt: exercise.updatedAt.toISOString(),
  }
}

function nameTaken(): NexusError {
  return new NexusError('EXERCISE_NAME_TAKEN', 409, 'An exercise with this name already exists')
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
}

// "Squat", "squat" and an NFD-encoded "Développé" (iOS keyboards) must be
// the same exercise, or progression splits in two. The DB enforces it via
// @@unique([userId, nameKey]) — a pre-check query would race.
function toNameKey(name: string): string {
  return name.normalize('NFC').toLocaleLowerCase('fr')
}

export function normalizeName(name: string): { name: string; nameKey: string } {
  const normalized = name.normalize('NFC')
  return { name: normalized, nameKey: toNameKey(normalized) }
}

// Seeds only if this user has never been seeded — renamed or archived seeded
// rows still carry isSeeded, so they are never re-created under their
// original name. skipDuplicates makes concurrent first reads safe (the
// @@unique([userId, nameKey]) turns the loser's inserts into no-ops) and
// leaves alone a custom exercise that already uses a catalog name in any case.
async function seedIfNeeded(fastify: FastifyInstance, userId: string): Promise<void> {
  const seeded = await fastify.prisma.exercise.count({ where: { userId, isSeeded: true } })
  if (seeded > 0) {
    return
  }
  await fastify.prisma.exercise.createMany({
    data: EXERCISE_CATALOG.map((entry) => ({
      userId,
      ...entry,
      ...normalizeName(entry.name),
      isSeeded: true,
    })),
    skipDuplicates: true,
  })
}

export async function list(
  fastify: FastifyInstance,
  userId: string,
  includeArchived: boolean,
): Promise<Exercise[]> {
  await seedIfNeeded(fastify, userId)
  const exercises = await fastify.prisma.exercise.findMany({
    where: { userId, ...(!includeArchived && { archivedAt: null }) },
  })
  // Sorted in JS with the French collator: Postgres' default collation puts
  // accented names ("Écarté poulie", "Élévations latérales") after "Z".
  return exercises.map(toApiExercise).sort((a, b) => a.name.localeCompare(b.name, 'fr'))
}

export async function create(
  fastify: FastifyInstance,
  userId: string,
  body: CreateExerciseInput,
): Promise<Exercise> {
  try {
    const exercise = await fastify.prisma.exercise.create({
      data: {
        userId,
        ...normalizeName(body.name),
        trackingType: body.trackingType,
        restSeconds: body.restSeconds ?? null,
      },
    })
    return toApiExercise(exercise)
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw nameTaken()
    }
    throw err
  }
}

export async function update(
  fastify: FastifyInstance,
  userId: string,
  exerciseId: string,
  body: UpdateExerciseInput,
): Promise<Exercise> {
  try {
    const exercise = await fastify.prisma.$transaction(async (tx) => {
      // FOR UPDATE pairs with the FOR SHARE taken by
      // workout-service.ts::assertTreeValid: a trackingType change and a
      // workout write referencing this exercise serialize instead of each
      // validating against a state the other is about to change.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Exercise" WHERE id = ${exerciseId} AND "userId" = ${userId} FOR UPDATE`
      if (locked.length === 0) {
        throw new NexusError('EXERCISE_NOT_FOUND', 404, 'Exercise not found')
      }
      const current = await tx.exercise.findUniqueOrThrow({ where: { id: exerciseId } })

      // Mel, 2026-09-29: the tracking type may change once used — every set
      // stays valid under any type (workout-set-rules.ts).

      return tx.exercise.update({
        where: { id: exerciseId },
        data: {
          ...(body.name !== undefined && normalizeName(body.name)),
          ...(body.trackingType !== undefined && { trackingType: body.trackingType }),
          ...(body.restSeconds !== undefined && { restSeconds: body.restSeconds }),
          // Keep the original archive date when re-sending archived: true.
          ...(body.archived !== undefined && {
            archivedAt: body.archived ? (current.archivedAt ?? new Date()) : null,
          }),
        },
      })
    })
    return toApiExercise(exercise)
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw nameTaken()
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      throw new NexusError('EXERCISE_NOT_FOUND', 404, 'Exercise not found')
    }
    throw err
  }
}

// FR-31. Archived exercises keep their history — only ownership gates this.
export async function getProgress(
  fastify: FastifyInstance,
  userId: string,
  exerciseId: string,
): Promise<ExerciseProgress> {
  const exercise = await fastify.prisma.exercise.findFirst({ where: { id: exerciseId, userId } })
  if (!exercise) {
    throw new NexusError('EXERCISE_NOT_FOUND', 404, 'Exercise not found')
  }

  const entries = await fastify.prisma.workoutExercise.findMany({
    where: { exerciseId, workoutLog: { userId } },
    // Deterministic input order so equal-score sets always resolve the same way.
    orderBy: [
      { workoutLog: { date: 'asc' } },
      { workoutLog: { createdAt: 'asc' } },
      { position: 'asc' },
    ],
    include: {
      workoutLog: { select: { id: true, date: true, createdAt: true } },
      sets: { where: { completedAt: { not: null } }, orderBy: { position: 'asc' } },
    },
  })

  // Story 30.2: warm-up, skill work and stretches are no progression.
  const points = buildProgress(
    exercise.trackingType,
    entries.filter((entry) => !excludedFromProgress(entry.section)).map((entry) => ({
      workoutId: entry.workoutLog.id,
      date: toDateKey(entry.workoutLog.date),
      createdAt: entry.workoutLog.createdAt.toISOString(),
      sets: entry.sets.map(toApiSet),
    })),
  )

  return { exercise: toApiExercise(exercise), metric: metricFor(exercise.trackingType), points }
}
