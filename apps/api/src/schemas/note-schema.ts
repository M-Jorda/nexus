import { z } from 'zod'
import { expectedUpdatedAtSchema } from '../lib/date-schema.js'

const MAX_CONTENT_LENGTH = 10_000

// Reject a raw NUL byte or an unpaired UTF-16 surrogate — Postgres' UTF-8
// TEXT columns throw an unhandled encoding error on either, which would
// otherwise surface as a generic 500 instead of this 400 validation error.
const NUL_CHAR = String.fromCharCode(0)
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/

function hasInvalidCharacters(value: string): boolean {
  return value.includes(NUL_CHAR) || LONE_SURROGATE.test(value)
}

const contentSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_CONTENT_LENGTH)
  .refine((value) => !hasInvalidCharacters(value), 'Content contains invalid characters')

// Optional client-generated key, reused from the same idempotency ledger
// `/sync` writes to (SyncOperation) — closes the online-first/offline-fallback
// duplicate-create risk noted in deferred-work.md (Epic 10 review). See
// services/idempotency.ts for how it's applied.
const idempotencyKeySchema = z.string().uuid().optional()

export const createNoteSchema = z.object({
  content: contentSchema,
  idempotencyKey: idempotencyKeySchema,
})

export type CreateNoteInput = z.infer<typeof createNoteSchema>

export const updateNoteSchema = z.object({
  content: contentSchema,
  expectedUpdatedAt: expectedUpdatedAtSchema,
})

export type UpdateNoteInput = z.infer<typeof updateNoteSchema>

// Both optional and independent of each other: omitting both preserves the
// pre-pagination behavior of returning every note unbounded (deferred-work.md
// — no existing caller was forced to adopt pagination just because the
// mechanism now exists). `limit` alone (no `cursor`) fetches the first page.
export const listNotesQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
})
export type ListNotesQuery = z.infer<typeof listNotesQuerySchema>
