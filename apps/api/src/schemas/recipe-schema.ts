import { z } from 'zod'
import { MealType } from '@nexus/types'
import { calendarDateSchema } from '../lib/date-schema.js'

// Values per 100 g (same bound as a meal entry's nutrients).
const per100 = z.number().finite().nonnegative().max(20_000)

export const saveRecipeSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    portions: z.number().int().min(1).max(100),
    favorite: z.boolean().optional(),
    ingredients: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(200),
            grams: z.number().finite().positive().max(20_000),
            calories: per100,
            protein: per100,
            carbs: per100,
            fat: per100,
          })
          .strict(),
      )
      .min(1)
      .max(50),
  })
  .strict()
export type SaveRecipeInput = z.infer<typeof saveRecipeSchema>

export const favoriteRecipeSchema = z.object({ favorite: z.boolean() }).strict()

export const logRecipeSchema = z
  .object({
    date: calendarDateSchema,
    mealType: z.nativeEnum(MealType),
    portions: z.number().finite().positive().max(50),
    // Client-generated key (same ledger as meal entries): a retried log after
    // a lost reply returns the entry already created instead of a duplicate.
    idempotencyKey: z.string().uuid().optional(),
  })
  .strict()
export type LogRecipeInput = z.infer<typeof logRecipeSchema>
