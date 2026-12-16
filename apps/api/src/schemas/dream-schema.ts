import { z } from 'zod'
import { expectedUpdatedAtSchema } from '../lib/date-schema.js'

const MAX_NARRATIVE_LENGTH = 10_000
const MAX_TITLE_LENGTH = 200

// Reject a raw NUL byte or an unpaired UTF-16 surrogate — Postgres' UTF-8
// TEXT columns throw an unhandled encoding error on either, which would
// otherwise surface as a generic 500 instead of this 400 validation error.
// Same guard as note-schema.ts's contentSchema.
const NUL_CHAR = String.fromCharCode(0)
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/

function hasInvalidCharacters(value: string): boolean {
  return value.includes(NUL_CHAR) || LONE_SURROGATE.test(value)
}

const narrativeSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_NARRATIVE_LENGTH)
  .refine((value) => !hasInvalidCharacters(value), 'Narrative contains invalid characters')

// Empty-string titles from a form that was opened and left blank are
// normalized to `undefined` (→ stored as `null`), not persisted as `""` —
// AC2 requires `title: null` when the field is omitted, and a UI that always
// submits a string field shouldn't have to special-case "empty" vs "absent".
const titleSchema = z
  .string()
  .trim()
  .max(MAX_TITLE_LENGTH)
  .refine((value) => !hasInvalidCharacters(value), 'Title contains invalid characters')
  .optional()
  .transform((value) => (value === '' ? undefined : value))

const tagArraySchema = z.array(z.string().trim().min(1)).optional().default([])

const dreamFieldsSchema = {
  title: titleSchema,
  narrative: narrativeSchema,
  emotions: tagArraySchema,
  symbols: tagArraySchema,
  clarityRating: z.number().int().min(1).max(5).optional(),
}

// Same ledger-reuse rationale as note-schema.ts's idempotencyKeySchema —
// only the create route accepts/uses it, update never needed it.
export const createDreamSchema = z.object({ ...dreamFieldsSchema, idempotencyKey: z.string().uuid().optional() })
export type CreateDreamInput = z.infer<typeof createDreamSchema>

export const updateDreamSchema = z.object({ ...dreamFieldsSchema, expectedUpdatedAt: expectedUpdatedAtSchema })
export type UpdateDreamInput = z.infer<typeof updateDreamSchema>

// See note-schema.ts::listNotesQuerySchema — same optional, additive
// pagination mechanism, independent of the existing q/emotion filters.
export const listDreamsQuerySchema = z.object({
  q: z.string().trim().min(1).optional(),
  emotion: z.string().trim().min(1).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
})
export type ListDreamsQuery = z.infer<typeof listDreamsQuerySchema>
