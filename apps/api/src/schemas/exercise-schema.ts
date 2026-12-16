import { z } from 'zod'

export const trackingTypeSchema = z.enum(['WEIGHT_REPS', 'BODYWEIGHT_REPS', 'DURATION', 'DISTANCE'])

const restSecondsSchema = z.number().int().min(0).max(3_600).nullable().optional()

export const createExerciseSchema = z.object({
  name: z.string().trim().min(1).max(100),
  trackingType: trackingTypeSchema,
  restSeconds: restSecondsSchema,
})
export type CreateExerciseInput = z.infer<typeof createExerciseSchema>

export const updateExerciseSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  trackingType: trackingTypeSchema.optional(),
  restSeconds: restSecondsSchema,
  archived: z.boolean().optional(),
})
export type UpdateExerciseInput = z.infer<typeof updateExerciseSchema>

// Query strings are always strings — only the literal "true" opts in.
export const listExercisesQuerySchema = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
})
