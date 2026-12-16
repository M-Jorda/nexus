import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import type { Event as PrismaEvent } from '@prisma/client'
import { normalizePlace } from '@nexus/types'
import type { CalendarKind, Event, EventAutoRule, EventRecurrence } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import type { CreateEventInput, UpdateEventInput } from '../schemas/event-schema.js'
import { createIdempotently } from './idempotency.js'

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function parseDateKey(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`)
}

export function toApiEvent(event: PrismaEvent): Event {
  return {
    ...event,
    date: toDateKey(event.date),
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
    kind: event.kind as CalendarKind,
    endDate: event.endDate ? toDateKey(event.endDate) : null,
    recurrence: (event.recurrence as EventRecurrence | null) ?? null,
    recurrenceUntil: event.recurrenceUntil ? toDateKey(event.recurrenceUntil) : null,
    autoRule: (event.autoRule as EventAutoRule | null) ?? null,
  }
}

// Mel, 2026-09-27 — the calendar fields a request carries, as Prisma data
// (conditional spreads: an omitted field is never written).
export function calendarData(body: CreateEventInput | UpdateEventInput) {
  return {
    ...(body.kind !== undefined && { kind: body.kind }),
    ...(body.endDate !== undefined && { endDate: body.endDate ? parseDateKey(body.endDate) : null }),
    ...(body.recurrence !== undefined && { recurrence: body.recurrence }),
    ...(body.recurrenceDays !== undefined && { recurrenceDays: [...new Set(body.recurrenceDays)].sort((a, b) => a - b) }),
    ...(body.recurrenceUntil !== undefined && {
      recurrenceUntil: body.recurrenceUntil ? parseDateKey(body.recurrenceUntil) : null,
    }),
    ...(body.priority !== undefined && { priority: body.priority }),
    ...(body.autoRule !== undefined && { autoRule: body.autoRule }),
    ...(body.remindDaysBefore !== undefined && { remindDaysBefore: body.remindDaysBefore }),
    ...(body.categoryId !== undefined && { categoryId: body.categoryId }),
    ...(body.place !== undefined && { place: normalizePlace(body.place) }),
  }
}

async function assertOwnCategory(fastify: FastifyInstance, userId: string, categoryId: string | null | undefined) {
  if (!categoryId) return
  const category = await fastify.prisma.eventCategory.findFirst({ where: { id: categoryId, userId }, select: { id: true } })
  if (!category) throw new NexusError('CATEGORY_NOT_FOUND', 404, 'Category not found')
}

async function findOwnedOrThrow(fastify: FastifyInstance, userId: string, eventId: string): Promise<PrismaEvent> {
  const event = await fastify.prisma.event.findFirst({ where: { id: eventId, userId } })
  if (!event) {
    throw new NexusError('EVENT_NOT_FOUND', 404, 'Event not found')
  }
  return event
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'
}

async function runMutationOrNotFound<T>(mutation: () => Promise<T>): Promise<T> {
  try {
    return await mutation()
  } catch (err) {
    if (isRecordNotFound(err)) {
      throw new NexusError('EVENT_NOT_FOUND', 404, 'Event not found')
    }
    throw err
  }
}

export async function create(fastify: FastifyInstance, userId: string, body: CreateEventInput): Promise<Event> {
  await assertOwnCategory(fastify, userId, body.categoryId)
  return createIdempotently(
    fastify,
    userId,
    'event',
    body.idempotencyKey,
    body,
    async (entityId) => {
      const existing = await fastify.prisma.event.findFirst({ where: { id: entityId, userId } })
      return existing ? toApiEvent(existing) : null
    },
    async () => {
      const event = await fastify.prisma.event.create({
        data: {
          userId,
          title: body.title,
          date: parseDateKey(body.date),
          startTime: body.startTime ?? null,
          endTime: body.endTime ?? null,
          description: body.description ?? null,
          // Mel: no time given → the whole day.
          allDay: body.allDay ?? !body.startTime,
          ...calendarData(body),
          // A planned workout checks itself when a set is done that day.
          ...(body.kind === 'workout' && body.autoRule === undefined && { autoRule: 'workout' }),
        },
      })
      return { id: event.id, entity: toApiEvent(event) }
    },
  )
}

// Every stored event touching [from, to]: single days in it, multi-day ones
// overlapping it, and recurring rules still running (the caller expands them
// — packages/types/src/calendar.ts).
export async function list(fastify: FastifyInstance, userId: string, from: string, to: string): Promise<Event[]> {
  const start = parseDateKey(from)
  const events = await fastify.prisma.event.findMany({
    where: {
      userId,
      date: { lte: parseDateKey(to) },
      OR: [
        { recurrence: null, date: { gte: start } },
        { recurrence: null, endDate: { gte: start } },
        // A multi-day occurrence starting before the end of a rule can still
        // overlap the range: a year of margin.
        { recurrence: { not: null }, OR: [{ recurrenceUntil: null }, { recurrenceUntil: { gte: new Date(start.getTime() - 366 * 86_400_000) } }] },
      ],
    },
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
  })
  return events.map(toApiEvent)
}

export async function get(fastify: FastifyInstance, userId: string, eventId: string): Promise<Event> {
  const event = await findOwnedOrThrow(fastify, userId, eventId)
  return toApiEvent(event)
}

export async function update(
  fastify: FastifyInstance,
  userId: string,
  eventId: string,
  body: UpdateEventInput,
): Promise<Event> {
  await findOwnedOrThrow(fastify, userId, eventId)
  await assertOwnCategory(fastify, userId, body.categoryId)

  // Conditional spread (not a plain object literal) so an omitted field never
  // becomes an explicit `key: undefined` — same pattern as habit-service.ts's
  // update(), required by Prisma's update types under exactOptionalPropertyTypes.
  //
  // `allDay: true` without an explicit `startTime`/`endTime` in the same
  // request would otherwise leave whatever times were already stored on the
  // row untouched — the Zod refine only validates the request body, not the
  // resulting merged state. Force both to null whenever this request turns
  // the event into an all-day one, unless it's simultaneously setting a new
  // time (which the same refine already forbids alongside allDay: true).
  const clearingTimesForAllDay = body.allDay === true

  const data = {
    ...(body.title !== undefined && { title: body.title }),
    ...(body.date !== undefined && { date: parseDateKey(body.date) }),
    ...(body.startTime !== undefined ? { startTime: body.startTime } : clearingTimesForAllDay && { startTime: null }),
    ...(body.endTime !== undefined ? { endTime: body.endTime } : clearingTimesForAllDay && { endTime: null }),
    ...(body.description !== undefined && { description: body.description }),
    ...(body.allDay !== undefined && { allDay: body.allDay }),
    ...calendarData(body),
  }
  // Optimistic concurrency — see workout-service.ts::update's comment for
  // the full rationale. Omitting `expectedUpdatedAt` preserves the prior
  // unconditional-update behavior.
  let event: PrismaEvent
  if (body.expectedUpdatedAt !== undefined) {
    // See workout-service.ts::update's comment: Prisma silently no-ops
    // `updateMany` on a fully empty `data` object, so `updatedAt` is forced
    // in explicitly to guarantee there's always something to SET — unlike
    // note/dream, `data` here genuinely can be empty (a request carrying
    // only `expectedUpdatedAt` with no other field is valid per the schema).
    const result = await fastify.prisma.event.updateMany({
      where: { id: eventId, updatedAt: new Date(body.expectedUpdatedAt) },
      data: { ...data, updatedAt: new Date() },
    })
    if (result.count === 0) {
      const current = await fastify.prisma.event.findUnique({ where: { id: eventId } })
      if (!current) {
        throw new NexusError('EVENT_NOT_FOUND', 404, 'Event not found')
      }
      throw new NexusError(
        'EVENT_CONFLICT',
        409,
        'This event was modified by another request since you last loaded it',
      )
    }
    event = await fastify.prisma.event.findUniqueOrThrow({ where: { id: eventId } })
  } else {
    event = await runMutationOrNotFound(() => fastify.prisma.event.update({ where: { id: eventId }, data }))
  }
  return toApiEvent(event)
}

export async function deleteEvent(fastify: FastifyInstance, userId: string, eventId: string): Promise<void> {
  await findOwnedOrThrow(fastify, userId, eventId)
  await runMutationOrNotFound(() => fastify.prisma.event.delete({ where: { id: eventId } }))
}
