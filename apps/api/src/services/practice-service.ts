import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import {
  DEFAULT_STEPS_GOAL,
  PRACTICE_LOOKBACK_DAYS,
  autoCheckedSocles,
  buildPractice,
  type PersonalInfo,
  type Practice,
  type PracticeSocleRow,
  type SocleRule,
} from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import { linkLearning } from './learning-service.js'
import { dayDate, firstUserId, livedParisDate, parisDate } from '../lib/day-keys.js'
import { markAppAnswer } from '../lib/app-answer.js'
import { planFromExamen } from '../lib/examen-plan.js'
import { toApiEvent } from './event-service.js'

// Epic 21 — La Voie, la Terre (Musashi, Gorin no sho, the Earth scroll):
// the daily foundation. Mel's socles are daily habits flagged `socle`; the
// steps and workout ones check themselves; one of the nine principles a
// day; the evening review ("examen du soir") dictated and counted. The
// computing is shared with the phone (@nexus/types practice.ts).

async function socles(prisma: PrismaClient, userId: string) {
  return prisma.habit.findMany({
    where: { userId, socle: true, archived: false },
    // Required ones first.
    orderBy: [{ socleRequired: 'desc' }, { createdAt: 'asc' }],
  })
}

// What the automatic rules say about `day` (Paris).
async function autoState(prisma: PrismaClient, userId: string, day: string) {
  const [user, activity, workouts] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { personalInfo: true } }),
    prisma.dailyActivity.findUnique({
      where: { userId_date: { userId, date: dayDate(day) } },
      select: { steps: true },
    }),
    prisma.workoutLog.count({
      where: {
        userId,
        date: dayDate(day),
        exercises: { some: { sets: { some: { completedAt: { not: null } } } } },
      },
    }),
  ])
  const goal = (user?.personalInfo as PersonalInfo | null)?.stepsGoal ?? DEFAULT_STEPS_GOAL
  const steps = activity?.steps ?? 0
  return { steps: { value: steps, goal, met: steps >= goal }, workout: { met: workouts > 0 } }
}

// A rule met → the habit is logged done for the day (idempotent). Never
// un-checks: Mel may have checked it by hand. Which socles: the shared rule
// (@nexus/types practice.ts).
async function applyAutoRules(prisma: PrismaClient, userId: string, day: string): Promise<number> {
  const [habits, state] = await Promise.all([socles(prisma, userId), autoState(prisma, userId, day)])
  const checked = autoCheckedSocles({
    socles: habits.map(toSocleRow),
    steps: state.steps.value,
    stepsGoal: state.steps.goal,
    workoutDone: state.workout.met,
  })
  for (const habitId of checked) {
    await prisma.habitLog.upsert({
      where: { habitId_date: { habitId, date: dayDate(day) } },
      create: { habitId, userId, date: dayDate(day), completed: true },
      update: { completed: true },
    })
  }
  return checked.length
}

function toSocleRow(habit: Awaited<ReturnType<typeof socles>>[number]): PracticeSocleRow {
  return {
    id: habit.id,
    name: habit.name,
    required: habit.socleRequired,
    autoRule: habit.autoRule,
    minimal: habit.minimal,
    createdDay: parisDate(habit.createdAt),
    timesPerWeek: habit.timesPerWeek,
  }
}

// Story 27.2: loads the rows and computes with the phone's own function
// (@nexus/types practice.ts::buildPractice).
export async function today(
  fastify: FastifyInstance,
  userId: string,
  now = new Date(),
): Promise<Practice> {
  const prisma = fastify.prisma as unknown as PrismaClient
  // The day lived (until 05:00): the Terre and the examen of the evening.
  const day = livedParisDate(now)
  await applyAutoRules(prisma, userId, day)
  const [habits, state, examen] = await Promise.all([
    socles(prisma, userId),
    autoState(prisma, userId, day),
    prisma.examenLog.findUnique({ where: { userId_date: { userId, date: dayDate(day) } } }),
  ])
  const since = new Date(dayDate(day).getTime() - PRACTICE_LOOKBACK_DAYS * 86_400_000)
  const [absences, logs, learnings] = await Promise.all([
    prisma.event.findMany({ where: { userId, kind: 'absence', date: { lte: dayDate(day) } } }),
    prisma.habitLog.findMany({
      where: { habitId: { in: habits.map((h) => h.id) }, date: { gte: since } },
      select: { habitId: true, date: true, completed: true },
    }),
    prisma.card.groupBy({
      by: ['habitId'],
      where: { userId, habitId: { in: habits.map((h) => h.id) } },
      _count: { _all: true },
    }),
  ])
  return buildPractice({
    day,
    socles: habits.map(toSocleRow),
    logs: logs.map((log) => ({ habitId: log.habitId, date: log.date.toISOString().slice(0, 10), completed: log.completed })),
    steps: state.steps.value,
    stepsGoal: state.steps.goal,
    workoutDone: state.workout.met,
    examenDone: examen !== null,
    absences: absences.map(toApiEvent),
    learnings: Object.fromEntries(learnings.map((row) => [row.habitId!, row._count._all])),
  })
}

// One-off set-up of Mel's socles (existing names are skipped).
export async function setup(
  fastify: FastifyInstance,
  userId: string,
  items: Array<{
    name: string
    icon: string
    autoRule: SocleRule | null
    minimal?: string | null | undefined
  }>,
): Promise<number> {
  const existing = await fastify.prisma.habit.findMany({
    where: { userId, archived: false },
    select: { id: true, name: true, socle: true },
  })
  let created = 0
  for (const item of items) {
    const found = existing.find((h) => h.name.toLowerCase() === item.name.toLowerCase())
    if (found) {
      // Eau: an existing socle takes the new minimal version.
      if (found.socle && item.minimal !== undefined) {
        await fastify.prisma.habit.update({
          where: { id: found.id },
          data: { minimal: item.minimal },
        })
      }
      continue
    }
    await fastify.prisma.habit.create({
      data: {
        userId,
        name: item.name,
        icon: item.icon,
        colour: '#FF6B1A',
        frequency: 'daily',
        socle: true,
        autoRule: item.autoRule,
        minimal: item.minimal ?? null,
      },
    })
    created += 1
  }
  return created
}

// Mel, 2026-09-27: socles added, moved between required and secondary, or
// removed from the app at any time. An existing habit of the same name
// becomes the socle rather than a duplicate.
export async function addSocle(
  fastify: FastifyInstance,
  userId: string,
  input: { name: string; required: boolean },
): Promise<{ habitId: string }> {
  const existing = await fastify.prisma.habit.findFirst({
    where: { userId, archived: false, name: { equals: input.name, mode: 'insensitive' } },
    select: { id: true },
  })
  if (existing) {
    await fastify.prisma.habit.update({
      where: { id: existing.id },
      data: { socle: true, socleRequired: input.required },
    })
    return { habitId: existing.id }
  }
  const habit = await fastify.prisma.habit.create({
    data: {
      userId,
      name: input.name,
      icon: '🎯',
      colour: '#FF6B1A',
      frequency: 'daily',
      socle: true,
      socleRequired: input.required,
    },
  })
  return { habitId: habit.id }
}

async function ownSocle(fastify: FastifyInstance, userId: string, habitId: string): Promise<void> {
  const habit = await fastify.prisma.habit.findFirst({
    where: { id: habitId, userId, socle: true, archived: false },
    select: { id: true },
  })
  if (!habit) throw new NexusError('HABIT_NOT_FOUND', 404, 'Socle not found')
}

export async function updateSocle(
  fastify: FastifyInstance,
  userId: string,
  habitId: string,
  input: { name?: string | undefined; required?: boolean | undefined },
): Promise<void> {
  await ownSocle(fastify, userId, habitId)
  await fastify.prisma.habit.update({
    where: { id: habitId },
    data: {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.required !== undefined && { socleRequired: input.required }),
    },
  })
}

// Archived, not deleted: its history (logs, learnings) stays.
export async function removeSocle(fastify: FastifyInstance, userId: string, habitId: string): Promise<void> {
  await ownSocle(fastify, userId, habitId)
  await fastify.prisma.habit.update({ where: { id: habitId }, data: { archived: true } })
}

export async function recordExamen(
  fastify: FastifyInstance,
  userId: string,
  noteId: string,
  now = new Date(),
): Promise<void> {
  const note = await fastify.prisma.note.findFirst({
    where: { id: noteId, userId },
    select: { id: true },
  })
  if (!note) throw new NexusError('NOTE_NOT_FOUND', 404, 'Note not found')
  const date = dayDate(livedParisDate(now))
  await fastify.prisma.examenLog.upsert({
    where: { userId_date: { userId, date } },
    create: { userId, date, noteId },
    update: { noteId },
  })
  await planFromExamen(fastify.prisma, userId, noteId)
  await markAppAnswer(fastify.prisma, userId, noteId)
}

// Eau: a learning dictated from a socle. Filed now if the note is already
// sorted, else when the sort runs (PendingLearning).
export async function recordLearning(
  fastify: FastifyInstance,
  userId: string,
  habitId: string,
  noteId: string,
): Promise<{ linked: number; pending: boolean }> {
  const prisma = fastify.prisma as unknown as PrismaClient
  const [habit, note] = await Promise.all([
    prisma.habit.findFirst({ where: { id: habitId, userId, socle: true }, select: { id: true } }),
    prisma.note.findFirst({ where: { id: noteId, userId }, select: { sortedAt: true } }),
  ])
  if (!habit) throw new NexusError('HABIT_NOT_FOUND', 404, 'Socle not found')
  if (!note) throw new NexusError('NOTE_NOT_FOUND', 404, 'Note not found')
  await markAppAnswer(prisma, userId, noteId)
  if (note.sortedAt) {
    return { linked: await linkLearning(prisma, userId, noteId, habitId), pending: false }
  }
  await prisma.pendingLearning.upsert({
    where: { noteId },
    create: { noteId, habitId, userId },
    update: { habitId },
  })
  return { linked: 0, pending: true }
}

// 23:50 Paris: the day's automatic checks even if the app wasn't opened.
export async function closeDay(prisma: PrismaClient, now = new Date()): Promise<number> {
  const userId = await firstUserId(prisma)
  return userId ? applyAutoRules(prisma, userId, parisDate(now)) : 0
}

// For the Sunday review.
export async function weekStats(
  prisma: PrismaClient,
  userId: string,
  monday: string,
  sunday: string,
) {
  const habits = await socles(prisma, userId)
  const [logs, examens] = await Promise.all([
    prisma.habitLog.findMany({
      where: {
        habitId: { in: habits.map((h) => h.id) },
        completed: true,
        date: { gte: dayDate(monday), lte: dayDate(sunday) },
      },
      select: { habitId: true, date: true },
    }),
    prisma.examenLog.count({
      where: { userId, date: { gte: dayDate(monday), lte: dayDate(sunday) } },
    }),
  ])
  // Full days: every required socle done.
  const required = new Set(habits.filter((h) => h.socleRequired).map((h) => h.id))
  const perDay = new Map<string, number>()
  for (const log of logs) {
    if (!required.has(log.habitId)) continue
    const key = log.date.toISOString().slice(0, 10)
    perDay.set(key, (perDay.get(key) ?? 0) + 1)
  }
  const fullDays =
    required.size === 0 ? 0 : [...perDay.values()].filter((count) => count >= required.size).length
  return { socles: habits.length, fullDays, examens }
}
