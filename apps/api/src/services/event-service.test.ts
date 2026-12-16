import { describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { NexusError } from '../lib/nexus-error.js'
import * as eventService from './event-service.js'

const USER_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222'

interface FakeEvent {
  id: string
  userId: string
  title: string
  date: Date
  startTime: string | null
  endTime: string | null
  description: string | null
  allDay: boolean
  createdAt: Date
  updatedAt: Date
}

function day(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`)
}

function makeFakeFastify(initialEvents: FakeEvent[] = []): FastifyInstance {
  const events = new Map(initialEvents.map((e) => [e.id, e]))
  let counter = 0

  return {
    prisma: {
      event: {
        create: vi.fn(async ({ data }: { data: Omit<FakeEvent, 'id' | 'createdAt' | 'updatedAt'> }) => {
          counter += 1
          const event: FakeEvent = { id: `event-${counter}`, createdAt: new Date(), updatedAt: new Date(), ...data }
          events.set(event.id, event)
          return { ...event }
        }),
        // list()'s overlap query, for non-recurring events (the recurring
        // branch is covered against real Postgres in calendar.test.ts):
        // starts before the range ends, and starts or ends in/after it.
        findMany: vi.fn(
          async ({
            where,
          }: {
            where: { userId: string; date: { lte: Date }; OR: Array<{ date?: { gte: Date } }> }
          }) => {
            const start = where.OR[0]!.date!.gte.getTime()
            return [...events.values()]
              .filter((e) => {
                const end = (e as FakeEvent & { endDate?: Date | null }).endDate ?? e.date
                return (
                  e.userId === where.userId &&
                  e.date.getTime() <= where.date.lte.getTime() &&
                  (e.date.getTime() >= start || end.getTime() >= start)
                )
              })
              .sort((a, b) => a.date.getTime() - b.date.getTime())
          },
        ),
        findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) => {
          const event = events.get(where.id)
          if (!event || event.userId !== where.userId) return null
          return { ...event }
        }),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<FakeEvent> }) => {
          const event = events.get(where.id)
          if (!event) throw new Error('not found')
          Object.assign(event, data, { updatedAt: new Date() })
          return { ...event }
        }),
        updateMany: vi.fn(
          async ({ where, data }: { where: { id: string; updatedAt: Date }; data: Partial<FakeEvent> }) => {
            const event = events.get(where.id)
            if (!event || event.updatedAt.getTime() !== where.updatedAt.getTime()) {
              return { count: 0 }
            }
            Object.assign(event, data, { updatedAt: new Date() })
            return { count: 1 }
          },
        ),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          const event = events.get(where.id)
          return event ? { ...event } : null
        }),
        findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => {
          const event = events.get(where.id)
          if (!event) throw new Error('not found')
          return { ...event }
        }),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => {
          const event = events.get(where.id)
          if (!event) throw new Error('not found')
          events.delete(where.id)
          return event
        }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any
}

describe('event-service', () => {
  it('AC1: creates an event with all fields stored', async () => {
    const fastify = makeFakeFastify()
    const event = await eventService.create(fastify, USER_ID, {
      title: 'Dentist',
      date: '2026-06-18',
      startTime: '14:30',
      endTime: '15:00',
      description: 'Annual checkup',
    })

    expect(event.title).toBe('Dentist')
    expect(event.startTime).toBe('14:30')
    expect(event.allDay).toBe(false)
  })

  it('AC2: lists events within a date range for the caller only', async () => {
    const fastify = makeFakeFastify()
    await eventService.create(fastify, USER_ID, { title: 'In range', date: '2026-06-15' })
    await eventService.create(fastify, USER_ID, { title: 'Out of range', date: '2026-07-01' })
    await eventService.create(fastify, OTHER_USER_ID, { title: 'Not mine', date: '2026-06-15' })

    const events = await eventService.list(fastify, USER_ID, '2026-06-01', '2026-06-30')

    expect(events.map((e) => e.title)).toEqual(['In range'])
  })

  it('AC3: all-day and timed events are distinguishable by the allDay field', async () => {
    const fastify = makeFakeFastify()
    const timed = await eventService.create(fastify, USER_ID, {
      title: 'Meeting',
      date: '2026-06-18',
      startTime: '09:00',
      endTime: '10:00',
    })
    const allDay = await eventService.create(fastify, USER_ID, { title: 'Holiday', date: '2026-06-19', allDay: true })

    expect(timed.allDay).toBe(false)
    expect(allDay.allDay).toBe(true)
    expect(allDay.startTime).toBeNull()
  })

  it('AC4: updates only the provided fields, preserving the rest', async () => {
    const fastify = makeFakeFastify()
    const event = await eventService.create(fastify, USER_ID, { title: 'Original', date: '2026-06-18' })

    const updated = await eventService.update(fastify, USER_ID, event.id, { title: 'Renamed' })

    expect(updated.title).toBe('Renamed')
    expect(updated.date).toBe('2026-06-18')
  })

  it('optimistic concurrency: succeeds when expectedUpdatedAt matches the stored row', async () => {
    const fastify = makeFakeFastify()
    const event = await eventService.create(fastify, USER_ID, { title: 'Original', date: '2026-06-18' })

    const updated = await eventService.update(fastify, USER_ID, event.id, {
      title: 'Edited',
      expectedUpdatedAt: event.updatedAt,
    })

    expect(updated.title).toBe('Edited')
  })

  it('optimistic concurrency: throws EVENT_CONFLICT when expectedUpdatedAt does not match the stored row (a concurrent writer got there first)', async () => {
    const fastify = makeFakeFastify()
    const event = await eventService.create(fastify, USER_ID, { title: 'Original', date: '2026-06-18' })

    await expect(
      eventService.update(fastify, USER_ID, event.id, {
        title: 'Stale writer',
        expectedUpdatedAt: '2020-01-01T00:00:00.000Z',
      }),
    ).rejects.toMatchObject({ code: 'EVENT_CONFLICT', statusCode: 409 })
  })

  it('AC5: deletes an event, removing it from subsequent list responses', async () => {
    const fastify = makeFakeFastify()
    const event = await eventService.create(fastify, USER_ID, { title: 'To delete', date: '2026-06-18' })

    await eventService.deleteEvent(fastify, USER_ID, event.id)
    const events = await eventService.list(fastify, USER_ID, '2026-06-01', '2026-06-30')

    expect(events).toHaveLength(0)
  })

  it('throws EVENT_NOT_FOUND for another user event id', async () => {
    const fastify = makeFakeFastify([
      {
        id: 'other-event',
        userId: OTHER_USER_ID,
        title: 'Not mine',
        date: day('2026-06-18'),
        startTime: null,
        endTime: null,
        description: null,
        allDay: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ])

    await expect(eventService.get(fastify, USER_ID, 'other-event')).rejects.toThrow(NexusError)
  })

  // get()'s ownership guard was already covered above, but update()/deleteEvent()
  // had no equivalent unit test — the fake Prisma's own update()/delete() mocks
  // (unlike findFirst()) don't filter on userId themselves, so a regression that
  // dropped findOwnedOrThrow() from either function would previously have only
  // been caught by the (real-Postgres) integration suite, never by this file.
  it('throws EVENT_NOT_FOUND when update() targets another user event id', async () => {
    const fastify = makeFakeFastify([
      {
        id: 'other-event',
        userId: OTHER_USER_ID,
        title: 'Not mine',
        date: day('2026-06-18'),
        startTime: null,
        endTime: null,
        description: null,
        allDay: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ])

    await expect(eventService.update(fastify, USER_ID, 'other-event', { title: 'Hijacked' })).rejects.toThrow(
      NexusError,
    )
  })

  it('throws EVENT_NOT_FOUND when deleteEvent() targets another user event id', async () => {
    const fastify = makeFakeFastify([
      {
        id: 'other-event',
        userId: OTHER_USER_ID,
        title: 'Not mine',
        date: day('2026-06-18'),
        startTime: null,
        endTime: null,
        description: null,
        allDay: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ])

    await expect(eventService.deleteEvent(fastify, USER_ID, 'other-event')).rejects.toThrow(NexusError)
  })
})
