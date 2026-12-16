import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import type { Habit as PrismaHabit, HabitLog as PrismaHabitLog } from '@prisma/client'
import type { Habit, HabitLog } from '@nexus/types'
import { Frequency } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import type { CreateHabitInput, UpdateHabitInput, LogHabitInput } from '../schemas/habit-schema.js'
import { createIdempotently } from './idempotency.js'

const HEATMAP_WINDOW_DAYS = 90

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function parseDateKey(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`)
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date)
  copy.setUTCDate(copy.getUTCDate() + days)
  return copy
}

// Monday-anchored ISO week key (e.g. "2026-W25") — weekly habits track
// consecutive *weeks* with at least one completion, not consecutive days.
function toWeekKey(date: Date): string {
  const anchor = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const isoDayNum = anchor.getUTCDay() || 7 // Mon=1 .. Sun=7
  anchor.setUTCDate(anchor.getUTCDate() + 1 - isoDayNum)
  const yearStart = new Date(Date.UTC(anchor.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil((Math.round((anchor.getTime() - yearStart.getTime()) / 86_400_000) + 1) / 7)
  return `${anchor.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`
}

// Walks backward one period (day or ISO week) at a time from the most
// recently logged date, counting while each period was marked completed.
// Stops at the first missing or skipped period — a skip anywhere in that
// walk-back makes the streak 0 without needing to inspect every log.
export function computeStreak(logs: Array<{ date: Date; completed: boolean }>, frequency: Frequency): number {
  if (logs.length === 0) {
    return 0
  }

  const isWeekly = frequency === Frequency.WEEKLY
  const keyOf = isWeekly ? toWeekKey : toDateKey
  const step = isWeekly ? 7 : 1

  const completedKeys = new Set(logs.filter((l) => l.completed).map((l) => keyOf(l.date)))
  const mostRecentDate = logs.reduce((max, l) => (l.date > max ? l.date : max), logs[0]!.date)

  let cursor = mostRecentDate
  let streak = 0
  while (completedKeys.has(keyOf(cursor))) {
    streak += 1
    cursor = addDays(cursor, -step)
  }
  return streak
}

// Whether the *current* period (today for a daily habit, this ISO week for a
// weekly one) already has a completed log — drives the check circle's filled
// state. Without this, a page refresh after checking in would show the
// circle empty again even though the HabitLog was saved.
//
// Known limitation: `new Date()` here is the server's clock (UTC in the
// Docker container), while the client keys its log dates by *local* calendar
// day (apps/mobile/src/lib/format.ts's todayDateKey). For a positive UTC
// offset (e.g. Mel's CET/CEST), the two disagree on "today" for the first
// 1-2 hours after local midnight — a genuine same-day check-in in that window
// can render as unchecked until the server's UTC day catches up. The
// HabitLog itself is saved under the correct local day regardless (streaks
// and the heatmap are unaffected); only this display flag is transiently
// stale. Fixing it fully would mean threading the client's timezone through
// every read, which is out of scope for a single-user LAN app — not done.
function isCompletedForCurrentPeriod(logs: Array<{ date: Date; completed: boolean }>, frequency: Frequency): boolean {
  const keyOf = frequency === Frequency.WEEKLY ? toWeekKey : toDateKey
  const currentKey = keyOf(new Date())
  return logs.some((l) => l.completed && keyOf(l.date) === currentKey)
}

function toApiHabit(habit: PrismaHabit, streak: number, completedToday: boolean): Habit {
  return {
    ...habit,
    frequency: habit.frequency as Frequency,
    streak,
    completedToday,
    createdAt: habit.createdAt.toISOString(),
    updatedAt: habit.updatedAt.toISOString(),
  }
}

function toApiHabitLog(log: PrismaHabitLog): HabitLog {
  return {
    ...log,
    date: toDateKey(log.date),
    createdAt: log.createdAt.toISOString(),
  }
}

async function findOwnedOrThrow(fastify: FastifyInstance, userId: string, habitId: string): Promise<PrismaHabit> {
  const habit = await fastify.prisma.habit.findFirst({ where: { id: habitId, userId } })
  if (!habit) {
    throw new NexusError('HABIT_NOT_FOUND', 404, 'Habit not found')
  }
  return habit
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'
}

async function runMutationOrNotFound<T>(mutation: () => Promise<T>): Promise<T> {
  try {
    return await mutation()
  } catch (err) {
    if (isRecordNotFound(err)) {
      throw new NexusError('HABIT_NOT_FOUND', 404, 'Habit not found')
    }
    throw err
  }
}

function statsFor(habit: PrismaHabit, logs: PrismaHabitLog[]): Habit {
  const frequency = habit.frequency as Frequency
  return toApiHabit(habit, computeStreak(logs, frequency), isCompletedForCurrentPeriod(logs, frequency))
}

async function statsForOne(fastify: FastifyInstance, habit: PrismaHabit): Promise<Habit> {
  const logs = await fastify.prisma.habitLog.findMany({ where: { habitId: habit.id } })
  return statsFor(habit, logs)
}

export async function create(fastify: FastifyInstance, userId: string, body: CreateHabitInput): Promise<Habit> {
  const habit = await fastify.prisma.habit.create({
    data: { userId, name: body.name, icon: body.icon, colour: body.colour, frequency: body.frequency },
  })
  return toApiHabit(habit, 0, false)
}

export async function list(fastify: FastifyInstance, userId: string): Promise<Habit[]> {
  const habits = await fastify.prisma.habit.findMany({ where: { userId, archived: false } })
  if (habits.length === 0) {
    return []
  }

  const logs = await fastify.prisma.habitLog.findMany({
    where: { habitId: { in: habits.map((h) => h.id) } },
  })
  const logsByHabit = new Map<string, PrismaHabitLog[]>()
  for (const log of logs) {
    const bucket = logsByHabit.get(log.habitId)
    if (bucket) {
      bucket.push(log)
    } else {
      logsByHabit.set(log.habitId, [log])
    }
  }

  return habits.map((habit) => statsFor(habit, logsByHabit.get(habit.id) ?? []))
}

export async function get(fastify: FastifyInstance, userId: string, habitId: string): Promise<Habit> {
  const habit = await findOwnedOrThrow(fastify, userId, habitId)
  return statsForOne(fastify, habit)
}

export async function update(
  fastify: FastifyInstance,
  userId: string,
  habitId: string,
  body: UpdateHabitInput,
): Promise<Habit> {
  await findOwnedOrThrow(fastify, userId, habitId)

  // Conditional spread (not a plain object literal) so an omitted field never
  // becomes an explicit `key: undefined` — Prisma's update types reject that
  // under exactOptionalPropertyTypes, since it's ambiguous with "unset this".
  const data = {
    ...(body.name !== undefined && { name: body.name }),
    ...(body.icon !== undefined && { icon: body.icon }),
    ...(body.colour !== undefined && { colour: body.colour }),
    ...(body.frequency !== undefined && { frequency: body.frequency }),
    ...(body.archived !== undefined && { archived: body.archived }),
  }
  const habit = await runMutationOrNotFound(() => fastify.prisma.habit.update({ where: { id: habitId }, data }))
  return statsForOne(fastify, habit)
}

export async function logCompletion(
  fastify: FastifyInstance,
  userId: string,
  habitId: string,
  body: LogHabitInput,
): Promise<Habit> {
  const habit = await findOwnedOrThrow(fastify, userId, habitId)

  // Unlike notes/dreams/events/meal entries, a HabitLog's business identity
  // is (habitId, date), not a client-generated row id — the upsert below is
  // already naturally idempotent on its own for a literal retry with the
  // same value. The ledger check still matters for the online-first/offline
  // -fallback race (deferred-work.md, Epic 10 review): a stale offline write
  // queued after a real online success must not silently replay an older
  // `completed` value over a newer one. `entityId` is the habit's own id
  // (stable across repeats) rather than a fabricated per-call id, since
  // there is no other natural per-operation identity to store here.
  return createIdempotently(
    fastify,
    userId,
    'habit_log',
    body.idempotencyKey,
    { habitId, ...body },
    async (entityId) => {
      const owned = await fastify.prisma.habit.findFirst({ where: { id: entityId, userId } })
      return owned ? statsForOne(fastify, owned) : null
    },
    async () => {
      const date = parseDateKey(body.date)
      await runMutationOrNotFound(() =>
        fastify.prisma.habitLog.upsert({
          where: { habitId_date: { habitId, date } },
          create: { habitId, userId, date, completed: body.completed },
          update: { completed: body.completed },
        }),
      )
      return { id: habitId, entity: await statsForOne(fastify, habit) }
    },
  )
}

export async function getLogs(fastify: FastifyInstance, userId: string, habitId: string): Promise<HabitLog[]> {
  await findOwnedOrThrow(fastify, userId, habitId)

  const since = addDays(new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z'), -(HEATMAP_WINDOW_DAYS - 1))
  const logs = await fastify.prisma.habitLog.findMany({
    where: { habitId, date: { gte: since } },
    orderBy: { date: 'asc' },
  })
  return logs.map(toApiHabitLog)
}
