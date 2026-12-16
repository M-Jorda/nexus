import { z } from 'zod'
import { calendarDateSchema } from '../lib/date-schema.js'

// Epic 17 — Mémoire (tasks, places, facts, cards).

const text = (max: number) => z.string().trim().min(1).max(max)

// Optional free text: '' and null both mean "none".
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value === '' || value === undefined ? null : value))

export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM')

export const saveTaskSchema = z
  .object({
    title: text(300),
    dueDate: calendarDateSchema.nullable().optional(),
    dueTime: timeSchema.nullable().optional(),
    // Absent = leave the done state as it is.
    done: z.boolean().optional(),
    // Epic 23: absent = leave the battle link as it is.
    battleId: z.string().uuid().nullable().optional(),
    // Mel, 2026-10-10: 'plan' (the examen's plan of a day), 'missed' (not
    // done, said at the next examen); absent = leave it as it is.
    origin: z.enum(['user', 'ai', 'plan', 'missed']).optional(),
    // Mel, 2026-10-10: a project's step in the order Mel dragged it.
    position: z.number().int().min(0).max(10_000).nullable().optional(),
  })
  .strict()
  .refine((task) => !task.dueTime || task.dueDate, {
    message: 'A time needs a date',
    path: ['dueTime'],
  })
export type SaveTaskInput = z.infer<typeof saveTaskSchema>

export const listTasksQuerySchema = z.object({ status: z.enum(['open', 'done']).default('open') })

export const savePlaceSchema = z
  .object({ name: text(200), address: optionalText(500), note: optionalText(5000) })
  .strict()
export type SavePlaceInput = z.infer<typeof savePlaceSchema>

export const createFactSchema = z
  .object({
    personId: z.string().uuid().optional(),
    placeId: z.string().uuid().optional(),
    text: text(1000),
  })
  .strict()
  .refine((fact) => (fact.personId === undefined) !== (fact.placeId === undefined), {
    message: 'A fact belongs to exactly one person or one place',
  })
export type CreateFactInput = z.infer<typeof createFactSchema>

export const updateFactSchema = z.object({ text: text(1000) }).strict()

export const listFactsQuerySchema = z
  .object({ personId: z.string().uuid().optional(), placeId: z.string().uuid().optional() })
  .refine((q) => (q.personId === undefined) !== (q.placeId === undefined), {
    message: 'Give exactly one of personId or placeId',
  })

export const saveCardSchema = z
  .object({
    kind: z.enum(['notion', 'stumble']),
    title: text(200),
    body: text(5000),
    problem: optionalText(5000),
    fix: optionalText(5000),
    project: optionalText(200),
    context: z.enum(['school', 'work']).nullable().optional(),
    // Epic 24: absent = leave the source as it is ('' or null clears it).
    source: z
      .string()
      .trim()
      .max(200)
      .nullable()
      .optional()
      .transform((value) => (value === '' ? null : value)),
  })
  .strict()
export type SaveCardInput = z.infer<typeof saveCardSchema>

export const listCardsQuerySchema = z.object({
  kind: z.enum(['notion', 'stumble']).optional(),
  context: z.enum(['school', 'work']).optional(),
  habitId: z.string().uuid().optional(),
  personId: z.string().uuid().optional(),
})

export const listAiActionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(100),
})

// ── Epic 18 ──
export const saveApplicationSchema = z
  .object({
    company: text(200),
    role: optionalText(200),
    status: z.enum(['applied', 'interview', 'offer', 'rejected']),
    appliedAt: calendarDateSchema.nullable().optional(),
    notes: optionalText(5000),
  })
  .strict()
export type SaveApplicationInput = z.infer<typeof saveApplicationSchema>

export const addInterviewSchema = z
  .object({ date: calendarDateSchema.nullable().optional(), notes: optionalText(5000) })
  .strict()
export type AddInterviewInput = z.infer<typeof addInterviewSchema>
