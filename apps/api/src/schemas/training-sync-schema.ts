import { z } from 'zod'
import { COACH_NOTES_MAX, DEFAULT_REPS_MAX, DEFAULT_SETS_MAX, EXERCISE_COACH_KINDS, EXERCISE_EQUIPMENT, MUSCLE_IDS } from '@nexus/types'
import { calendarDateSchema } from '../lib/date-schema.js'
import { trackingTypeSchema } from './exercise-schema.js'
import { instantSchema, sectionIdSchema, workoutSetInputSchema } from './workout-schema.js'

// Payloads of the Epic 12 training sync entities (mobile offline writes,
// Story 12.3). Same bounds as the online routes; .strict() so a payload
// shape drift between app versions fails loudly instead of silently
// dropping fields.

// Mel, 2026-10-06 — the muscles and the AI coach (@nexus/types). Optional:
// absent from an older app, kept as the server has them.
const muscleListSchema = z.array(z.enum(MUSCLE_IDS)).max(MUSCLE_IDS.length)
const exerciseMusclesSchema = z
  .object({
    primary: muscleListSchema,
    secondary: muscleListSchema,
    by: z.enum(['ai', 'mel']),
    catalogId: z.string().trim().min(1).max(120).nullable().optional(),
    rev: z.number().int().min(1).max(100).optional(),
  })
  .strict()
const exerciseCoachSchema = z
  .object({
    kind: z.enum(EXERCISE_COACH_KINDS),
    text: z.string().trim().min(1).max(400),
    reason: z.string().trim().max(600),
    at: z.string().datetime(),
    dismissed: z.boolean(),
  })
  .strict()
// Mel, 2026-10-23 — what Mel explained to the coach.
const exerciseCoachNotesSchema = z
  .array(
    z
      .object({
        at: z.string().datetime(),
        text: z.string().trim().min(1).max(400),
        movementChangedOn: calendarDateSchema.optional(),
      })
      .strict(),
  )
  .max(COACH_NOTES_MAX)
// Story 32.1 — equipment, load unit, default sets and reps, favourite.
const exerciseSettingsSchema = z
  .object({
    equipment: z.enum(EXERCISE_EQUIPMENT).nullable().optional(),
    loadUnit: z.enum(['kg', 'lb']).nullable().optional(),
    defaultSets: z.number().int().min(1).max(DEFAULT_SETS_MAX).nullable().optional(),
    defaultReps: z.number().int().min(1).max(DEFAULT_REPS_MAX).nullable().optional(),
    favourite: z.boolean().optional(),
  })
  .strict()
const workoutCoachReviewSchema = z
  .object({
    summary: z.string().trim().min(1).max(1_200),
    under: muscleListSchema,
    over: muscleListSchema,
    at: z.string().datetime(),
    lighterWeek: z.boolean().optional(),
  })
  .strict()

export const exerciseSyncPayloadSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    trackingType: trackingTypeSchema,
    restSeconds: z.number().int().min(0).max(3_600).nullable().optional(),
    // Required: an absent flag must not silently un-archive (the phone
    // always sends it).
    archived: z.boolean(),
    muscles: exerciseMusclesSchema.nullable().optional(),
    coach: exerciseCoachSchema.nullable().optional(),
    coachNotes: exerciseCoachNotesSchema.nullable().optional(),
    settings: exerciseSettingsSchema.nullable().optional(),
  })
  .strict()

export const workoutLogSyncPayloadSchema = z
  .object({
    date: calendarDateSchema,
    name: z.string().trim().min(1).max(100),
    startedAt: instantSchema.nullable().optional(),
    endedAt: instantSchema.nullable().optional(),
    note: z.string().trim().max(2_000).nullable().optional(),
    perceivedEffort: z.number().int().min(1).max(10).nullable().optional(),
    soreness: z.number().int().min(0).max(3).nullable().optional(),
    sorenessNote: z.string().trim().max(200).nullable().optional(),
    coachReview: workoutCoachReviewSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (body) =>
      !body.startedAt || !body.endedAt || Date.parse(body.endedAt) >= Date.parse(body.startedAt),
    {
      message: 'endedAt must not be before startedAt',
      path: ['endedAt'],
    },
  )

export const workoutExerciseSyncPayloadSchema = z
  .object({
    workoutLogId: z.string().uuid(),
    exerciseId: z.string().uuid(),
    position: z.number().int().min(0).max(1_000),
    note: z.string().trim().max(500).nullable().optional(),
    // Mel, 2026-10-06 — supersets. Optional: an older app keeps them.
    supersetId: z.string().uuid().nullable().optional(),
    restSeconds: z.number().int().min(0).max(3_600).nullable().optional(),
    // Story 30.2. Optional: an older app keeps it.
    section: sectionIdSchema,
  })
  .strict()

export const workoutSetSyncPayloadSchema = workoutSetInputSchema.extend({
  workoutExerciseId: z.string().uuid(),
  position: z.number().int().min(0).max(1_000),
})
