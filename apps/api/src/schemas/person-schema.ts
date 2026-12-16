import { z } from 'zod'

const MAX_NAME_LENGTH = 200
const MAX_NOTE_LENGTH = 10_000
export const MAX_LINKS = 10

// Same guard as dream-schema.ts's narrative/title fields — a raw NUL byte or
// an unpaired UTF-16 surrogate throws an unhandled Postgres encoding error
// otherwise, surfacing as a 500 instead of this 400 validation error.
const NUL_CHAR = String.fromCharCode(0)
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/

function hasInvalidCharacters(value: string): boolean {
  return value.includes(NUL_CHAR) || LONE_SURROGATE.test(value)
}

const nameSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_NAME_LENGTH)
  .refine((value) => !hasInvalidCharacters(value), 'Name contains invalid characters')

// Empty-string optional fields from a form left blank are normalized to
// `undefined` (→ stored as `null`) — same rationale as dream-schema.ts's
// titleSchema.
const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((value) => !hasInvalidCharacters(value), 'Contains invalid characters')
    .optional()
    .nullable()
    .transform((value) => (value === '' || value === null ? undefined : value))

export const linkSchema = z.object({
  type: z.enum(['phone', 'email', 'github', 'linkedin', 'website']),
  value: z.string().trim().min(1).max(500),
})

const personFieldsSchema = {
  name: nameSchema,
  photoUrl: optionalTrimmed(2000),
  relationType: optionalTrimmed(100),
  note: z
    .string()
    .trim()
    .max(MAX_NOTE_LENGTH)
    .refine((value) => !hasInvalidCharacters(value), 'Note contains invalid characters')
    .optional()
    .nullable()
    .transform((value) => (value === '' || value === null ? undefined : value)),
  links: z.array(linkSchema).max(MAX_LINKS).optional().default([]),
  // Story 17.1: "MM-DD". Absent = unchanged on update (older app versions
  // don't send it and must not wipe a birthday the AI found); null = clear.
  birthday: z
    .string()
    .regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Birthday must be MM-DD')
    .nullable()
    .optional(),
}

export const createPersonSchema = z.object({ ...personFieldsSchema, idempotencyKey: z.string().uuid().optional() })
export type CreatePersonInput = z.infer<typeof createPersonSchema>

export const updatePersonSchema = z.object(personFieldsSchema)
export type UpdatePersonInput = z.infer<typeof updatePersonSchema>

export const listPeopleQuerySchema = z.object({
  q: z.string().trim().min(1).optional(),
})
export type ListPeopleQuery = z.infer<typeof listPeopleQuerySchema>
