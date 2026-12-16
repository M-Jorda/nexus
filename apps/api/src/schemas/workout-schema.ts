import { z } from 'zod'
import { calendarDateSchema, expectedUpdatedAtSchema } from '../lib/date-schema.js'

// Instants accept a UTC offset ("+02:00" from a local-time serializer) as
// well as "Z" — both are valid ISO 8601 and `new Date()` parses both.
export const instantSchema = z.string().datetime({ offset: true })

export const createWorkoutSchema = z.object({
  date: calendarDateSchema,
  name: z.string().trim().min(1).max(100),
  startedAt: instantSchema.optional(),
})
export type CreateWorkoutInput = z.infer<typeof createWorkoutSchema>

// Shape-level bounds only: which metrics a set may carry depends on its
// exercise's trackingType, checked in workout-service.ts via
// lib/workout-set-rules.ts once the exercises are loaded. Negative weightKg
// (assistance) is allowed here and narrowed there.
// .strict() throughout the update body: a stale client still sending the
// pre-Epic-12 `exerciseSets` key must get a 400, not a 200 that silently
// saves nothing.
export const workoutSetInputSchema = z
  .object({
    reps: z.number().int().min(0).max(10_000).nullable().optional(),
    weightKg: z.number().finite().min(-500).max(2_000).nullable().optional(),
    durationSec: z.number().int().positive().max(86_400).nullable().optional(),
    distanceM: z.number().finite().positive().max(1_000_000).nullable().optional(),
    elevationM: z.number().finite().min(0).max(20_000).nullable().optional(),
    rpe: z.number().int().min(1).max(10).nullable().optional(),
    // Mel, 2026-10-23: the set's variant; absent from an older app (kept).
    variant: z.string().trim().min(1).max(40).nullable().optional(),
    // Story 30.2: a skill's best hold; absent from an older app (kept).
    holdSec: z.number().int().positive().max(86_400).nullable().optional(),
    completedAt: instantSchema.nullable().optional(),
  })
  .strict()

// Story 30.2 — a session's part (built-in or custom id); null: the main one,
// absent from an older client (kept).
export const sectionIdSchema = z.string().trim().min(1).max(64).nullable().optional()

// In the full-tree PUT, rows may carry their id: a known id is updated in
// place, an unknown one created under it, a missing one deleted (and
// tombstoned). Keeping ids stable is what lets the phone's pending offline
// edits of those rows survive a web save (Story 12.3 review).
const treeSetInputSchema = workoutSetInputSchema.extend({ id: z.string().uuid().optional() })

const workoutExerciseInputSchema = z
  .object({
    id: z.string().uuid().optional(),
    exerciseId: z.string().uuid(),
    note: z.string().trim().max(500).nullable().optional(),
    section: sectionIdSchema,
    sets: z.array(treeSetInputSchema).max(50),
  })
  .strict()

// Bounded so a single PUT can't force an unbounded delete + recreate batch —
// no realistic session has more than 50 exercises × 50 sets.
export const updateWorkoutSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    date: calendarDateSchema.optional(),
    startedAt: instantSchema.nullable().optional(),
    endedAt: instantSchema.nullable().optional(),
    note: z.string().trim().max(2_000).nullable().optional(),
    perceivedEffort: z.number().int().min(1).max(10).nullable().optional(),
    soreness: z.number().int().min(0).max(3).nullable().optional(),
    sorenessNote: z.string().trim().max(200).nullable().optional(),
    exercises: z.array(workoutExerciseInputSchema).max(50).optional(),
    expectedUpdatedAt: expectedUpdatedAtSchema,
  })
  // endedAt >= startedAt is checked in workout-service.ts::update against
  // the stored values too — a stop-the-stopwatch PUT only sends endedAt.
  .strict()
export type UpdateWorkoutInput = z.infer<typeof updateWorkoutSchema>
