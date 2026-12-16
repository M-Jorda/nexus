import type { FastifyInstance } from 'fastify'
import {
  type CalendarRangeResponse,
  DEFAULT_EVENT_CATEGORIES,
  DEFAULT_STEPS_GOAL,
  type EventAutoRule,
  type EventCategory,
  type PersonalInfo,
  autoRange,
  autoRuleDays,
  rangeCompletions,
} from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import { dayDate, dayKey, parisDate } from '../lib/day-keys.js'
import { list as listEvents } from './event-service.js'

// Mel, 2026-09-27 — the calendar: domains and their colours, occurrences
// checked by hand or by the data the app already syncs, and what it shows
// without being an event (birthdays, the Feu deadline).


function toApiCategory(category: { id: string; name: string; color: string; position: number }): EventCategory {
  return { id: category.id, name: category.name, color: category.color, position: category.position }
}

// The starting domains, created once (serialized per user: two first loads
// at once must not create them twice).
export async function listCategories(fastify: FastifyInstance, userId: string): Promise<EventCategory[]> {
  const categories = await fastify.prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`event-categories:${userId}`}, 0))`
    const existing = await tx.eventCategory.findMany({ where: { userId }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] })
    if (existing.length > 0) return existing
    const seeded = await tx.user.findUnique({ where: { id: userId }, select: { personalInfo: true } })
    if ((seeded?.personalInfo as { eventCategoriesSeeded?: boolean } | null)?.eventCategoriesSeeded) return existing
    await tx.eventCategory.createMany({
      data: DEFAULT_EVENT_CATEGORIES.map((category, position) => ({ userId, ...category, position })),
    })
    // Deleting every domain later must not bring the defaults back.
    await tx.user.update({
      where: { id: userId },
      data: { personalInfo: { ...((seeded?.personalInfo as object | null) ?? {}), eventCategoriesSeeded: true } },
    })
    return tx.eventCategory.findMany({ where: { userId }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] })
  })
  return categories.map(toApiCategory)
}

export async function createCategory(
  fastify: FastifyInstance,
  userId: string,
  input: { name: string; color: string },
): Promise<EventCategory> {
  const last = await fastify.prisma.eventCategory.findFirst({ where: { userId }, orderBy: { position: 'desc' } })
  const category = await fastify.prisma.eventCategory.create({
    data: { userId, ...input, position: (last?.position ?? -1) + 1 },
  })
  return toApiCategory(category)
}

async function ownCategory(fastify: FastifyInstance, userId: string, id: string): Promise<void> {
  const category = await fastify.prisma.eventCategory.findFirst({ where: { id, userId }, select: { id: true } })
  if (!category) throw new NexusError('CATEGORY_NOT_FOUND', 404, 'Category not found')
}

export async function updateCategory(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  input: { name?: string | undefined; color?: string | undefined; position?: number | undefined },
): Promise<EventCategory> {
  await ownCategory(fastify, userId, id)
  const category = await fastify.prisma.eventCategory.update({
    where: { id },
    data: {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.color !== undefined && { color: input.color }),
      ...(input.position !== undefined && { position: input.position }),
    },
  })
  return toApiCategory(category)
}

// Its events keep existing, without a domain (onDelete: SetNull).
export async function deleteCategory(fastify: FastifyInstance, userId: string, id: string): Promise<void> {
  await ownCategory(fastify, userId, id)
  await fastify.prisma.eventCategory.delete({ where: { id } })
}

async function ownEvent(fastify: FastifyInstance, userId: string, eventId: string): Promise<void> {
  const event = await fastify.prisma.event.findFirst({ where: { id: eventId, userId }, select: { id: true } })
  if (!event) throw new NexusError('EVENT_NOT_FOUND', 404, 'Event not found')
}

// One occurrence (keyed on its start day) checked or unchecked by hand.
export async function setCompletion(
  fastify: FastifyInstance,
  userId: string,
  eventId: string,
  date: string,
  done: boolean,
): Promise<void> {
  await ownEvent(fastify, userId, eventId)
  if (done) {
    await fastify.prisma.eventCompletion.upsert({
      where: { eventId_date: { eventId, date: dayDate(date) } },
      create: { eventId, userId, date: dayDate(date) },
      update: {},
    })
  } else {
    await fastify.prisma.eventCompletion.deleteMany({ where: { eventId, userId, date: dayDate(date) } })
  }
}

// The rows the automatic rules read in [from, to]; which days they meet is
// the shared rule (@nexus/types calendar-auto.ts).
async function autoDays(
  fastify: FastifyInstance,
  userId: string,
  rules: Set<EventAutoRule>,
  from: string,
  to: string,
): Promise<Record<EventAutoRule, Set<string>>> {
  const range = { gte: dayDate(from), lte: dayDate(to) }
  const keys = (rows: Array<{ date: Date }>) => rows.map((row) => dayKey(row.date))
  const [workouts, steps, user, weighIns, meals, examens] = await Promise.all([
    rules.has('workout')
      ? fastify.prisma.workoutLog.findMany({
          where: { userId, date: range, exercises: { some: { sets: { some: { completedAt: { not: null } } } } } },
          select: { date: true },
        })
      : [],
    rules.has('steps')
      ? fastify.prisma.dailyActivity.findMany({ where: { userId, date: range }, select: { date: true, steps: true } })
      : [],
    rules.has('steps') ? fastify.prisma.user.findUnique({ where: { id: userId }, select: { personalInfo: true } }) : null,
    rules.has('weighIn')
      ? fastify.prisma.weightLog.findMany({ where: { userId, date: range, source: { not: 'dismissed' } }, select: { date: true } })
      : [],
    rules.has('meals') ? fastify.prisma.mealEntry.findMany({ where: { userId, date: range }, select: { date: true } }) : [],
    rules.has('examen') ? fastify.prisma.examenLog.findMany({ where: { userId, date: range }, select: { date: true } }) : [],
  ])
  return autoRuleDays({
    workoutDays: keys(workouts),
    steps: steps.map((row) => ({ date: dayKey(row.date), steps: row.steps })),
    stepsGoal: (user?.personalInfo as PersonalInfo | null)?.stepsGoal ?? DEFAULT_STEPS_GOAL,
    weighInDays: keys(weighIns),
    mealDays: keys(meals),
    examenDays: keys(examens),
  })
}

export async function calendarRange(
  fastify: FastifyInstance,
  userId: string,
  from: string,
  to: string,
  now = new Date(),
): Promise<CalendarRangeResponse> {
  const [events, categories, manual, people, battles] = await Promise.all([
    listEvents(fastify, userId, from, to),
    listCategories(fastify, userId),
    fastify.prisma.eventCompletion.findMany({
      // Multi-day occurrences started before `from` are keyed on their start.
      where: { userId, date: { gte: new Date(dayDate(from).getTime() - 366 * 86_400_000), lte: dayDate(to) } },
      select: { eventId: true, date: true },
    }),
    fastify.prisma.person.findMany({ where: { userId, birthday: { not: null } }, select: { id: true, name: true, birthday: true } }),
    fastify.prisma.battle.findMany({
      where: { userId, status: 'active', deadline: { gte: dayDate(from), lte: dayDate(to) } },
      select: { id: true, title: true, deadline: true },
      orderBy: { deadline: 'asc' },
    }),
  ])

  // Automatic rules, up to today (a future occurrence is never done).
  const today = parisDate(now)
  const { occurrences, earliest } = autoRange(events, from, to, today)
  const met =
    occurrences.length > 0
      ? await autoDays(fastify, userId, new Set(occurrences.map((o) => o.rule.autoRule!)), earliest, today)
      : null
  const completions = rangeCompletions(
    manual.map((row) => ({ eventId: row.eventId, date: dayKey(row.date) })),
    occurrences,
    met,
    today,
  )

  return {
    events,
    categories,
    completions,
    birthdays: people.map((person) => ({ personId: person.id, name: person.name, birthday: person.birthday! })),
    battle: battles[0] ? { id: battles[0].id, title: battles[0].title, deadline: dayKey(battles[0].deadline) } : null,
    battles: battles.map((battle) => ({ id: battle.id, title: battle.title, deadline: dayKey(battle.deadline) })),
  }
}
