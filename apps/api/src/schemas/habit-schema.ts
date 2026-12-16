import { z } from 'zod'
import { Frequency } from '@nexus/types'

const nameSchema = z.string().trim().min(1).max(100)
const iconSchema = z.string().trim().min(1).max(8)
const colourSchema = z
  .string()
  .trim()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Colour must be a hex value like #4F7FFA')
const frequencySchema = z.nativeEnum(Frequency)
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')

export const createHabitSchema = z.object({
  name: nameSchema,
  icon: iconSchema,
  colour: colourSchema,
  frequency: frequencySchema,
})

export type CreateHabitInput = z.infer<typeof createHabitSchema>

// All fields optional — this is also how a habit gets archived
// (`{ archived: true }` with nothing else).
export const updateHabitSchema = z.object({
  name: nameSchema.optional(),
  icon: iconSchema.optional(),
  colour: colourSchema.optional(),
  frequency: frequencySchema.optional(),
  archived: z.boolean().optional(),
})

export type UpdateHabitInput = z.infer<typeof updateHabitSchema>

export const logHabitSchema = z.object({
  completed: z.boolean(),
  date: dateSchema,
  // Optional client-generated key, reused from the same idempotency ledger
  // `/sync` writes to (SyncOperation) — closes the online-first/offline
  // fallback duplicate-create risk noted in deferred-work.md (Epic 10
  // review). See services/idempotency.ts for how it's applied.
  idempotencyKey: z.string().uuid().optional(),
})

export type LogHabitInput = z.infer<typeof logHabitSchema>
