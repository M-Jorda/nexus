import { z } from 'zod'
import { MealType } from '@nexus/types'
import { calendarDateSchema } from '../lib/date-schema.js'

// A reasonable per-entry ceiling — bounds obviously-wrong client input (a
// misplaced decimal point, a unit mix-up) without constraining any real
// serving size.
const nutrientSchema = z.number().finite().nonnegative().max(20_000)

export const searchIngredientsSchema = z.object({
  q: z.string().trim().min(1),
})

// Values per 100 g, as the ingredient search / barcode lookup return them.
export const favoriteFoodSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    calories: nutrientSchema,
    protein: nutrientSchema,
    carbs: nutrientSchema,
    fat: nutrientSchema,
    source: z.enum(['ciqual', 'openfoodfacts']).optional(),
    // Mel, 2026-11-12: one of the product (« barre », 21.5 g).
    servingLabel: z.string().trim().min(1).max(20).optional(),
    servingGrams: z.number().finite().positive().max(2_000).optional(),
  })
  .strict()

export type FavoriteFoodInput = z.infer<typeof favoriteFoodSchema>

export const favoriteFoodParamsSchema = z.object({ id: z.string().uuid() })

// "HH:mm", 24 h.
const mealTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

export const createMealEntrySchema = z.object({
  date: calendarDateSchema,
  mealType: z.nativeEnum(MealType),
  food: z.string().trim().min(1).max(200),
  calories: nutrientSchema,
  protein: nutrientSchema,
  carbs: nutrientSchema,
  fat: nutrientSchema,
  quantity: z.number().finite().positive().max(100_000),
  unit: z.string().trim().min(1).max(20),
  // Mel, 2026-10-05: estimated from a photo (older phones never send it).
  estimated: z.boolean().optional(),
  // Mel, 2026-11-30: when it was eaten (older phones never send it).
  time: mealTimeSchema.optional(),
  // Optional client-generated key, reused from the same idempotency ledger
  // `/sync` writes to (SyncOperation) — closes the online-first/offline
  // fallback duplicate-create risk noted in deferred-work.md (Epic 10
  // review). See services/idempotency.ts for how it's applied.
  idempotencyKey: z.string().uuid().optional(),
})
export type CreateMealEntryInput = z.infer<typeof createMealEntrySchema>

export const updateMealEntrySchema = z.object({
  date: calendarDateSchema,
  mealType: z.nativeEnum(MealType),
  food: z.string().trim().min(1).max(200),
  calories: nutrientSchema,
  protein: nutrientSchema,
  carbs: nutrientSchema,
  fat: nutrientSchema,
  quantity: z.number().finite().positive().max(100_000),
  unit: z.string().trim().min(1).max(20),
  time: mealTimeSchema.optional(),
})
export type UpdateMealEntryInput = z.infer<typeof updateMealEntrySchema>

export const getLogsQuerySchema = z.object({
  date: calendarDateSchema,
})

export const barcodeParamsSchema = z.object({
  code: z.string().trim().min(4).max(32),
})

// Mel, 2026-09-26: day totals over a range (the week strip), ≤ 62 days.
export const getSummaryQuerySchema = z
  .object({ from: calendarDateSchema, to: calendarDateSchema })
  .refine((q) => q.from <= q.to, { message: 'from must be before to' })
  .refine((q) => (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 <= 62, { message: 'At most 62 days' })

