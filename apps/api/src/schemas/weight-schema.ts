import { z } from 'zod'

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')

const waistSchema = z.number().finite().min(20).max(300).nullable().optional()

export const logWeightSchema = z.object({
  date: dateSchema,
  weightKg: z.number().finite().positive().max(500),
  // Mel, 2026-10-04: the waist, optional.
  waistCm: waistSchema,
  // Same offline/online dedup key as logHabitSchema's — reused from the
  // SyncOperation ledger (services/idempotency.ts).
  idempotencyKey: z.string().uuid().optional(),
})
export type LogWeightInput = z.infer<typeof logWeightSchema>

export const updateWeightLogSchema = z.object({
  date: dateSchema,
  weightKg: z.number().finite().positive().max(500),
  waistCm: waistSchema,
})
export type UpdateWeightLogInput = z.infer<typeof updateWeightLogSchema>
