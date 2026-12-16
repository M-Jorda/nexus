import { z } from 'zod'
import { normalizePlace } from '@nexus/types'
import { calendarDateSchema, expectedUpdatedAtSchema } from '../lib/date-schema.js'

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Time must be in HH:mm format')
  .nullable()
  .optional()

// A day is stored as UTC midnight (event-service.ts's parseDateKey), so a
// plain string compare on "YYYY-MM-DD" keys sorts/compares correctly without
// needing to parse either side into a Date.
const MAX_RANGE_DAYS = 400

// Mel, 2026-09-27 — the calendar's rules (packages/types/src/calendar.ts),
// shared by create and update.
const calendarFields = {
  kind: z.enum(['event', 'task', 'workout', 'birthday', 'deadline', 'absence']).optional(),
  endDate: calendarDateSchema.nullable().optional(),
  recurrence: z.enum(['weekly', 'monthly', 'yearly']).nullable().optional(),
  recurrenceDays: z.array(z.number().int().min(1).max(7)).max(7).optional(),
  recurrenceUntil: calendarDateSchema.nullable().optional(),
  priority: z.number().int().min(0).max(2).optional(),
  autoRule: z.enum(['workout', 'steps', 'weighIn', 'meals', 'examen']).nullable().optional(),
  remindDaysBefore: z.number().int().min(0).max(60).nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  // Story 32.2: where it happens (packages/types/src/event-form.ts).
  place: z.string().nullable().optional().transform((place) => (place === undefined ? undefined : normalizePlace(place))),
}

// Only checkable when the request carries both dates (an update may move one).
const notBeforeStart = (body: { date?: string | undefined; endDate?: string | null | undefined; recurrenceUntil?: string | null | undefined }) =>
  !body.date || ((!body.endDate || body.endDate >= body.date) && (!body.recurrenceUntil || body.recurrenceUntil >= body.date))

export const createEventSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    date: calendarDateSchema,
    startTime: timeSchema,
    endTime: timeSchema,
    description: z.string().trim().max(2_000).nullable().optional(),
    allDay: z.boolean().optional(),
    ...calendarFields,
    // Optional client-generated key, reused from the same idempotency ledger
    // `/sync` writes to (SyncOperation) — closes the online-first/offline
    // fallback duplicate-create risk noted in deferred-work.md (Epic 10
    // review). See services/idempotency.ts for how it's applied.
    idempotencyKey: z.string().uuid().optional(),
  })
  .refine((body) => !body.startTime || !body.endTime || body.startTime < body.endTime, {
    message: 'endTime must be after startTime',
    path: ['endTime'],
  })
  .refine((body) => !body.allDay || (!body.startTime && !body.endTime), {
    message: 'All-day events cannot have startTime or endTime',
    path: ['allDay'],
  })
  .refine(notBeforeStart, { message: 'endDate and recurrenceUntil must not be before date', path: ['endDate'] })
export type CreateEventInput = z.infer<typeof createEventSchema>

export const updateEventSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    date: calendarDateSchema.optional(),
    startTime: timeSchema,
    endTime: timeSchema,
    description: z.string().trim().max(2_000).nullable().optional(),
    allDay: z.boolean().optional(),
    ...calendarFields,
    expectedUpdatedAt: expectedUpdatedAtSchema,
  })
  .refine((body) => !body.startTime || !body.endTime || body.startTime < body.endTime, {
    message: 'endTime must be after startTime',
    path: ['endTime'],
  })
  .refine((body) => !body.allDay || (!body.startTime && !body.endTime), {
    message: 'All-day events cannot have startTime or endTime',
    path: ['allDay'],
  })
  .refine(notBeforeStart, { message: 'endDate and recurrenceUntil must not be before date', path: ['endDate'] })
export type UpdateEventInput = z.infer<typeof updateEventSchema>

// Mel, 2026-09-27 — domains and their colours.
const colorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Colour must be #RRGGBB')
export const createCategorySchema = z.object({ name: z.string().trim().min(1).max(50), color: colorSchema }).strict()
export const updateCategorySchema = z
  .object({ name: z.string().trim().min(1).max(50).optional(), color: colorSchema.optional(), position: z.number().int().min(0).optional() })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update')

// One occurrence of an event, checked by hand.
export const completionParamsSchema = z.object({ id: z.string().uuid(), date: calendarDateSchema })

export const listEventsQuerySchema = z
  .object({
    from: calendarDateSchema,
    to: calendarDateSchema,
  })
  .refine((query) => query.from <= query.to, { message: '"from" must not be after "to"', path: ['to'] })
  .refine(
    (query) => {
      const days = (new Date(`${query.to}T00:00:00.000Z`).getTime() - new Date(`${query.from}T00:00:00.000Z`).getTime()) / 86_400_000
      return days <= MAX_RANGE_DAYS
    },
    { message: `Range must not exceed ${MAX_RANGE_DAYS} days`, path: ['to'] },
  )
