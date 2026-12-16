import type { FastifyInstance } from 'fastify'
import type { Prisma, WatchSession as WatchSessionRow } from '@prisma/client'
import type {
  DailyActivityRow,
  EnergyEstimateResponse,
  PersonalInfo,
  RoutePoint,
  WatchSession,
  WatchSessionKind,
} from '@nexus/types'
import { ENERGY_HISTORY_DAYS, buildEnergyEstimate, energyWindow } from '@nexus/types'
import type { PutDailyActivityInput } from '../schemas/activity-schema.js'
import { addDays, dayDate as parseDateKey, dayKey as toDateKey } from '../lib/day-keys.js'

// Re-pushed days update the fields they carry (a field the phone couldn't
// read is absent and keeps its value; null means "no data"); a scale
// weigh-in is written once per day and never over a manual or dismissed one.
// Serialized per user: a forced push from the settings can overlap the
// automatic one.
export async function putDailyActivity(
  fastify: FastifyInstance,
  userId: string,
  body: PutDailyActivityInput,
): Promise<{ days: number; weights: number; workouts: number; sessions: number }> {
  return fastify.prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`daily-activity:${userId}`}, 0))`
    for (const day of body.days) {
      const values = Object.fromEntries(
        (
          [
            'steps',
            'activeKcal',
            'totalKcal',
            'restingHeartRate',
            'sleepMinutes',
            'distanceM',
            'elevationM',
            'deepSleepMinutes',
            'remSleepMinutes',
            'lightSleepMinutes',
            'awakeMinutes',
            'spo2Avg',
            'spo2Min',
          ] as const
        )
          .filter((key) => day[key] !== undefined)
          .map((key) => [key, day[key] ?? null]),
      )
      await tx.dailyActivity.upsert({
        where: { userId_date: { userId, date: parseDateKey(day.date) } },
        create: { userId, date: parseDateKey(day.date), ...values },
        update: values,
      })
    }
    let weights = 0
    for (const weight of body.weights ?? []) {
      const date = parseDateKey(weight.date)
      const existing = await tx.weightLog.findMany({ where: { userId, date } })
      if (existing.some((log) => log.source !== 'healthconnect')) {
        continue
      }
      const synced = existing.find((log) => log.source === 'healthconnect')
      if (synced) {
        await tx.weightLog.update({ where: { id: synced.id }, data: { weightKg: weight.weightKg } })
      } else {
        await tx.weightLog.create({
          data: { userId, date, weightKg: weight.weightKg, source: 'healthconnect' },
        })
      }
      weights += 1
    }
    // Mel, 2026-09-28 — the watch's heart rate during each session; only
    // Mel's own sessions (an unknown id is one not synced yet: skipped).
    let workouts = 0
    for (const workout of body.workouts ?? []) {
      const { count } = await tx.workoutLog.updateMany({
        where: { id: workout.workoutId, userId },
        data: { avgHeartRate: workout.avgHeartRate, maxHeartRate: workout.maxHeartRate },
      })
      workouts += count
    }
    // Mel, 2026-09-30 — the watch's own workouts: a session already stored for
    // another account is left alone; a route is only ever added.
    let sessions = 0
    for (const session of body.sessions ?? []) {
      const existing = await tx.watchSession.findUnique({ where: { id: session.id }, select: { userId: true } })
      if (existing && existing.userId !== userId) continue
      const { route, ...fields } = session
      const values = {
        ...fields,
        date: parseDateKey(session.date),
        startAt: new Date(session.startAt),
        endAt: new Date(session.endAt),
        ...(route ? { route: route as unknown as Prisma.InputJsonValue } : {}),
      }
      await tx.watchSession.upsert({
        where: { id: session.id },
        create: { ...values, userId },
        update: values,
      })
      sessions += 1
    }
    return { days: body.days.length, weights, workouts, sessions }
  })
}

// What NEXUS received from the watch, newest first (the "Données santé"
// screen: lets Mel check that Health Connect really shares something).
export async function listDailyActivity(
  fastify: FastifyInstance,
  userId: string,
  days: number,
  range?: { from: string; to: string },
): Promise<DailyActivityRow[]> {
  const since = parseDateKey(range ? range.from : addDays(toDateKey(new Date()), -(days - 1)))
  const rows = await fastify.prisma.dailyActivity.findMany({
    where: { userId, date: { gte: since, ...(range ? { lte: parseDateKey(range.to) } : {}) } },
    orderBy: { date: 'desc' },
  })
  return rows.map((row) => ({
    date: toDateKey(row.date),
    steps: row.steps,
    activeKcal: row.activeKcal,
    totalKcal: row.totalKcal,
    restingHeartRate: row.restingHeartRate,
    sleepMinutes: row.sleepMinutes,
    ...watchDayFields(row),
    updatedAt: row.updatedAt.toISOString(),
  }))
}

// Mel, 2026-09-30 — what the watch publishes beyond steps and sleep length.
export function watchDayFields(row: {
  distanceM: number | null
  elevationM: number | null
  deepSleepMinutes: number | null
  remSleepMinutes: number | null
  lightSleepMinutes: number | null
  awakeMinutes: number | null
  spo2Avg: number | null
  spo2Min: number | null
}) {
  return {
    distanceM: row.distanceM,
    elevationM: row.elevationM,
    deepSleepMinutes: row.deepSleepMinutes,
    remSleepMinutes: row.remSleepMinutes,
    lightSleepMinutes: row.lightSleepMinutes,
    awakeMinutes: row.awakeMinutes,
    spo2Avg: row.spo2Avg,
    spo2Min: row.spo2Min,
  }
}

// Only the database is used: the coach's daily job calls it with `{ prisma }`.
// The computing is shared with the phone (@nexus/types energy-estimate.ts).
export async function estimate(
  fastify: Pick<FastifyInstance, 'prisma'>,
  userId: string,
  query: { days: number; to?: string | undefined },
): Promise<EnergyEstimateResponse> {
  const serverToday = toDateKey(new Date())
  const to = query.to ?? serverToday
  const notDismissed = { source: { not: 'dismissed' } }
  const lookBack = addDays(to, -(query.days - 1 + ENERGY_HISTORY_DAYS))
  const weighInDates = await fastify.prisma.weightLog.findMany({
    where: {
      userId,
      ...notDismissed,
      date: { gte: parseDateKey(lookBack < addDays(to, -365) ? lookBack : addDays(to, -365)), lte: parseDateKey(to) },
    },
    select: { date: true },
  })
  const { from, rangeStart } = energyWindow(
    to,
    query.days,
    weighInDates.map((row) => toDateKey(row.date)),
  )
  const between = { gte: parseDateKey(from), lte: parseDateKey(to) }

  const user = await fastify.prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { personalInfo: true },
  })
  const info = (user.personalInfo as PersonalInfo | null) ?? null
  const [meals, weighIns, activity, workouts, sessions] = await Promise.all([
    fastify.prisma.mealEntry.findMany({ where: { userId, date: between }, select: { date: true, calories: true } }),
    fastify.prisma.weightLog.findMany({
      where: { userId, date: between, ...notDismissed },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    }),
    fastify.prisma.dailyActivity.findMany({ where: { userId, date: between } }),
    fastify.prisma.workoutLog.findMany({
      where: { userId, date: between },
      include: { exercises: { include: { exercise: true, sets: true } } },
    }),
    fastify.prisma.watchSession.findMany({ where: { userId, date: between, linkedWorkoutId: null } }),
  ])

  return buildEnergyEstimate({
    profile: info
      ? {
          heightCm: info.heightCm,
          dateOfBirth: info.dateOfBirth,
          sex: info.sex,
          bmrKcal: info.bmrKcal ?? null,
          intakeOverrides: info.intakeOverrides ?? null,
        }
      : null,
    from,
    to,
    rangeStart,
    today: serverToday,
    meals: meals.map((meal) => ({ date: toDateKey(meal.date), calories: meal.calories })),
    weighIns: weighIns.map((log) => ({ date: toDateKey(log.date), weightKg: log.weightKg })),
    activity: activity.map((row) => ({
      date: toDateKey(row.date),
      steps: row.steps,
      activeKcal: row.activeKcal,
      totalKcal: row.totalKcal,
      restingHeartRate: row.restingHeartRate,
      sleepMinutes: row.sleepMinutes,
      ...watchDayFields(row),
    })),
    watchSessions: sessions.map((session) => ({
      date: toDateKey(session.date),
      kind: session.kind as WatchSessionKind,
      startAt: session.startAt.toISOString(),
      endAt: session.endAt.toISOString(),
      distanceM: session.distanceM,
      avgHeartRate: session.avgHeartRate,
      maxHeartRate: session.maxHeartRate,
      linkedWorkoutId: session.linkedWorkoutId,
      steps: session.steps,
    })),
    workouts: workouts.map((workout) => ({
      date: toDateKey(workout.date),
      startedAt: workout.startedAt?.toISOString() ?? null,
      endedAt: workout.endedAt?.toISOString() ?? null,
      avgHeartRate: workout.avgHeartRate,
      maxHeartRate: workout.maxHeartRate,
      exercises: workout.exercises.map((entry) => ({
        name: entry.exercise.name,
        trackingType: entry.exercise.trackingType,
        sets: entry.sets.map((set) => ({
          completed: set.completedAt !== null,
          distanceM: set.distanceM,
          durationSec: set.durationSec,
        })),
      })),
    })),
  })
}

export function toApiWatchSession(row: WatchSessionRow): WatchSession {
  return {
    id: row.id,
    date: toDateKey(row.date),
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    kind: row.kind as WatchSessionKind,
    exerciseType: row.exerciseType,
    title: row.title,
    source: row.source,
    avgHeartRate: row.avgHeartRate,
    maxHeartRate: row.maxHeartRate,
    distanceM: row.distanceM,
    elevationM: row.elevationM,
    activeKcal: row.activeKcal,
    steps: row.steps,
    linkedWorkoutId: row.linkedWorkoutId,
    route: (row.route as unknown as RoutePoint[] | null) ?? null,
    updatedAt: row.updatedAt.toISOString(),
  }
}
