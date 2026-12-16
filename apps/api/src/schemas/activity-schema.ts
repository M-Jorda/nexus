import { z } from 'zod'
import { calendarDateSchema } from '../lib/date-schema.js'

// Story 13.1 — what the phone pushes from Health Connect (Story 13.2).
export const putDailyActivitySchema = z
  .object({
    days: z
      .array(
        z
          .object({
            date: calendarDateSchema,
            steps: z.number().int().min(0).max(200_000).nullable().optional(),
            activeKcal: z.number().finite().min(0).max(20_000).nullable().optional(),
            totalKcal: z.number().finite().min(0).max(30_000).nullable().optional(),
            restingHeartRate: z.number().int().min(20).max(250).nullable().optional(),
            sleepMinutes: z.number().int().min(0).max(1_440).nullable().optional(),
            // Mel, 2026-09-30.
            distanceM: z.number().finite().min(0).max(300_000).nullable().optional(),
            elevationM: z.number().finite().min(0).max(10_000).nullable().optional(),
            deepSleepMinutes: z.number().int().min(0).max(1_440).nullable().optional(),
            remSleepMinutes: z.number().int().min(0).max(1_440).nullable().optional(),
            lightSleepMinutes: z.number().int().min(0).max(1_440).nullable().optional(),
            awakeMinutes: z.number().int().min(0).max(1_440).nullable().optional(),
            spo2Avg: z.number().finite().min(50).max(100).nullable().optional(),
            spo2Min: z.number().finite().min(50).max(100).nullable().optional(),
          })
          .strict(),
      )
      .max(60),
    weights: z
      .array(
        z
          .object({ date: calendarDateSchema, weightKg: z.number().finite().positive().max(500) })
          .strict(),
      )
      .max(60)
      .optional(),
    // Mel, 2026-09-28 — the watch's heart rate during each finished session.
    workouts: z
      .array(
        z
          .object({
            workoutId: z.string().uuid(),
            avgHeartRate: z.number().int().min(30).max(230),
            maxHeartRate: z.number().int().min(30).max(250),
          })
          .strict(),
      )
      .max(100)
      .optional(),
    // Mel, 2026-09-30 — the watch's own workouts; `route` absent keeps the
    // one stored (read once, on demand).
    sessions: z
      .array(
        z
          .object({
            id: z.string().trim().min(1).max(100),
            date: calendarDateSchema,
            startAt: z.string().datetime({ offset: true }),
            endAt: z.string().datetime({ offset: true }),
            kind: z.enum(['walk', 'run', 'bike', 'hike', 'swim', 'other']),
            exerciseType: z.number().int().min(0).max(1_000),
            title: z.string().max(200).nullable(),
            source: z.string().max(200).nullable(),
            avgHeartRate: z.number().int().min(30).max(230).nullable(),
            maxHeartRate: z.number().int().min(30).max(250).nullable(),
            distanceM: z.number().finite().min(0).max(1_000_000).nullable(),
            elevationM: z.number().finite().min(0).max(20_000).nullable(),
            activeKcal: z.number().finite().min(0).max(20_000).nullable(),
            steps: z.number().int().min(0).max(200_000).nullable(),
            linkedWorkoutId: z.string().uuid().nullable(),
            route: z
              .array(
                z
                  .object({
                    lat: z.number().min(-90).max(90),
                    lng: z.number().min(-180).max(180),
                    alt: z.number().finite().optional(),
                  })
                  .strict(),
              )
              .max(2_000)
              .nullable()
              .optional(),
          })
          .strict(),
      )
      .max(200)
      .optional(),
  })
  .strict()
export type PutDailyActivityInput = z.infer<typeof putDailyActivitySchema>

export const listDailyActivityQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
  // Mel, 2026-09-26: a given week (Accueil steps graph, previous weeks).
  from: calendarDateSchema.optional(),
  to: calendarDateSchema.optional(),
})

export const energyEstimateQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(365).default(90),
  // The phone's calendar day (the server's UTC day may differ at night).
  to: calendarDateSchema.optional(),
})
