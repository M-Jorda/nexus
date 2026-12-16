import { z } from 'zod'
import {
  APP_LOCALES,
  isBuiltInSection,
  isValidFirstName,
  OBJECTIVE_KINDS,
  OBJECTIVE_NAME_MAX,
  OBJECTIVE_TEXT_MAX,
  OBJECTIVES_MAX,
  SAVED_BLOCK_EXERCISES_MAX,
  SAVED_BLOCKS_MAX,
  SESSION_SECTIONS_MAX,
  TRAINING_EQUIPMENT,
  TRAINING_GOALS,
  TRAINING_LEVELS,
  TRAINING_PLACES,
} from '@nexus/types'
import { linkSchema, MAX_LINKS } from './person-schema.js'

export const updateNutritionTargetsSchema = z.object({
  calories: z.number().finite().positive().max(20_000),
  protein: z.number().finite().nonnegative().max(2_000),
  carbs: z.number().finite().nonnegative().max(2_000),
  fat: z.number().finite().nonnegative().max(2_000),
  // Mel, 2026-12-03: the phone's day the goal starts (the past keeps its own).
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})
export type UpdateNutritionTargetsInput = z.infer<typeof updateNutritionTargetsSchema>

const dateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')

// An exercise of a saved superset or block: its rest and its sets as targets.
const savedExerciseSchema = z
  .object({
    exerciseId: z.string().trim().min(1).max(64),
    restSeconds: z.number().int().min(0).max(3_600).nullable(),
    sets: z
      .array(
        z
          .object({
            reps: z.number().int().min(0).max(10_000).nullable(),
            weightKg: z.number().finite().min(-500).max(1_000).nullable(),
            durationSec: z.number().int().min(0).max(86_400).nullable(),
            distanceM: z.number().finite().min(0).max(1_000_000).nullable(),
            elevationM: z.number().finite().min(-10_000).max(100_000).nullable(),
            variant: z.string().trim().max(40).nullable(),
          })
          .strict(),
      )
      .max(20),
  })
  .strict()

const objectiveTextSchema = z.string().trim().max(OBJECTIVE_TEXT_MAX).nullable()

// Story 30.3: what Mel wants to achieve.
const objectiveSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    name: z.string().trim().min(1).max(OBJECTIVE_NAME_MAX),
    kind: z.enum(OBJECTIVE_KINDS),
    today: objectiveTextSchema,
    target: objectiveTextSchema,
    checkedAt: dateOnlySchema,
  })
  .strict()

// Every field optional/nullable — this form is filled in gradually (height
// today, a weight goal next month), unlike nutritionTargets which is always
// submitted as one complete block. `null` clears a field, `undefined`
// (omitted) leaves it untouched — same convention as updateHabitSchema.
export const updatePersonalInfoSchema = z.object({
  // Mel, 2026-10-08: how the AI calls the user (@nexus/types prompt-name.ts).
  firstName: z
    .string()
    .trim()
    .refine(isValidFirstName, 'First name: letters, hyphens and apostrophes, 3 words and 40 characters at most')
    .nullable()
    .optional(),
  dateOfBirth: dateOnlySchema.nullable().optional(),
  // Mel, 2026-11-25: the app's language, for what the PC writes.
  appLocale: z.enum(APP_LOCALES).nullable().optional(),
  sex: z.string().trim().max(30).nullable().optional(),
  heightCm: z.number().finite().positive().max(300).nullable().optional(),
  country: z.string().trim().max(100).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  photoUrl: z.string().trim().max(2000).nullable().optional(),
  note: z.string().trim().max(10_000).nullable().optional(),
  links: z.array(linkSchema).max(MAX_LINKS).optional(),
  targetWeightKg: z.number().finite().positive().max(500).nullable().optional(),
  targetWeightDate: dateOnlySchema.nullable().optional(),
  // Mel, 2026-09-26: daily steps goal.
  stepsGoal: z.number().int().min(1000).max(100_000).nullable().optional(),
  // Mel, 2026-10-04: the real resting metabolism, the chosen daily deficit
  // (negative: a surplus, to gain) and dated weight milestones.
  bmrKcal: z.number().int().min(800).max(5_000).nullable().optional(),
  dailyDeficitKcal: z.number().int().min(-1_500).max(1_500).nullable().optional(),
  weightGoals: z
    .array(
      z.object({
        weightKg: z.number().finite().positive().max(500),
        date: dateOnlySchema,
        // Mel, 2026-10-10: a major milestone and its reward chosen in advance.
        major: z.boolean().optional(),
        reward: z.string().trim().max(120).nullable().optional(),
      }),
    )
    .max(12)
    .optional(),
  // Mel, 2026-10-06: the training questionnaire (the AI coach plans from it).
  trainingProfile: z
    .object({
      goals: z.array(z.enum(TRAINING_GOALS)).min(1).max(TRAINING_GOALS.length),
      level: z.enum(TRAINING_LEVELS),
      equipment: z.array(z.enum(TRAINING_EQUIPMENT)).max(TRAINING_EQUIPMENT.length),
      place: z.enum(TRAINING_PLACES),
      minutes: z.number().int().min(10).max(240),
      perWeek: z.number().int().min(1).max(14),
      notes: z.string().trim().max(1_000).nullable(),
      // Optional: an older app doesn't send it (and keeps what is stored).
      objectives: z.array(objectiveSchema).max(OBJECTIVES_MAX).optional(),
    })
    .strict()
    .nullable()
    .optional(),
  // Mel, 2026-10-10 — Cap: the week's three priorities (its Monday).
  weekPriorities: z
    .object({ week: dateOnlySchema, items: z.array(z.string().trim().min(1).max(120)).max(3) })
    .strict()
    .nullable()
    .optional(),
  // Mel, 2026-11-04: the supersets kept to bring into other sessions.
  savedSupersets: z
    .array(
      z
        .object({
          id: z.string().trim().min(1).max(64),
          name: z.string().trim().min(1).max(80),
          exercises: z.array(savedExerciseSchema).min(2).max(10),
        })
        .strict(),
    )
    .max(50)
    .optional(),
  // Story 30.2: the sessions' parts (renames, additions, order). An empty
  // name is a built-in's own.
  sessionSections: z
    .array(z.object({ id: z.string().trim().min(1).max(64), name: z.string().trim().max(40) }).strict())
    .max(SESSION_SECTIONS_MAX)
    .refine((list) => new Set(list.map((section) => section.id)).size === list.length, 'Duplicate section')
    .refine((list) => list.every((section) => section.name || isBuiltInSection(section.id)), 'A section needs a name')
    .optional(),
  // Story 30.2: the blocks saved per section.
  savedBlocks: z
    .array(
      z
        .object({
          id: z.string().trim().min(1).max(64),
          name: z.string().trim().min(1).max(80),
          section: z.string().trim().min(1).max(64),
          exercises: z
            .array(savedExerciseSchema.extend({ linked: z.boolean() }))
            .min(1)
            .max(SAVED_BLOCK_EXERCISES_MAX),
        })
        .strict(),
    )
    .max(SAVED_BLOCKS_MAX)
    .optional(),
  // Mel's word on a logged day: complete (true) or not (false).
  intakeOverrides: z
    .record(dateOnlySchema, z.boolean())
    .refine((value) => Object.keys(value).length <= 400, 'At most 400 days')
    .optional(),
})
export type UpdatePersonalInfoInput = z.infer<typeof updatePersonalInfoSchema>
