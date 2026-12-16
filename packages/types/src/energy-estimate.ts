import type { DailyActivityRow, EnergyDay, EnergyEstimateResponse } from './api'
import { addDays } from './calendar'
import {
  ageOn,
  estimateEnergy,
  parseSex,
  watchSessionNetKcal,
  watchSessionOnFootKcal,
  workoutNetKcal,
  workoutOnFootKcal,
  type DayInput,
  type WatchSessionKindForEnergy,
} from './energy-model'

// Story 27.1 — the energy estimate from already-loaded data, shared by the
// API (energy-service.ts, reading Postgres) and the phone (reading its own
// tables): both compute the same days from the same rows.

// History loaded before the requested range: the weight trend and the
// 28-day recalibration need it.
export const ENERGY_HISTORY_DAYS = 60

// The days to load for `days` days ending `to`: 60 more before them, or back
// to the last weigh-in of the year when none falls in there.
export function energyWindow(
  to: string,
  days: number,
  weighInDates: readonly string[],
): { from: string; rangeStart: string } {
  const rangeStart = addDays(to, -(days - 1))
  const from = addDays(rangeStart, -ENERGY_HISTORY_DAYS)
  const inRange = weighInDates.some((date) => date >= from && date <= to)
  if (inRange) return { from, rangeStart }
  const earlier = weighInDates
    .filter((date) => date < from && date >= addDays(to, -365))
    .reduce<string | null>((latest, date) => (latest === null || date > latest ? date : latest), null)
  return { from: earlier ?? from, rangeStart }
}

export interface EnergyEstimateData {
  profile: {
    heightCm: number | null
    dateOfBirth: string | null
    sex: string | null
    // Mel's own resting metabolism (PersonalInfo.bmrKcal).
    bmrKcal?: number | null
    // Mel's word on logged days (PersonalInfo.intakeOverrides).
    intakeOverrides?: Record<string, boolean> | null
  } | null
  from: string
  to: string
  rangeStart: string
  // The device's (or the server's) today: the last day, when it is today or
  // the day before, is still being logged.
  today: string
  // Every meal entry in [from, to].
  meals: ReadonlyArray<{ date: string; calories: number }>
  // In [from, to], oldest first (date, then logged time); dismissed ones left out.
  weighIns: ReadonlyArray<{ date: string; weightKg: number }>
  activity: ReadonlyArray<Omit<DailyActivityRow, 'updatedAt'>>
  workouts: ReadonlyArray<{
    date: string
    startedAt: string | null
    endedAt: string | null
    avgHeartRate: number | null
    maxHeartRate: number | null
    exercises: ReadonlyArray<{
      name: string
      trackingType: string
      sets: ReadonlyArray<{ completed: boolean; distanceM: number | null; durationSec: number | null }>
    }>
  }>
  // Mel, 2026-09-30 — the watch's own workouts in [from, to]; those covering a
  // NEXUS session (linked) are left out by the caller or here.
  watchSessions?: ReadonlyArray<{
    date: string
    kind: WatchSessionKindForEnergy
    startAt: string
    endAt: string
    distanceM: number | null
    avgHeartRate: number | null
    maxHeartRate: number | null
    linkedWorkoutId: string | null
    steps?: number | null
  }>
}

type EnergyWorkout = EnergyEstimateData['workouts'][number]

// The usual resting heart rate: the median of the days that have one.
function medianRestingBpm(activity: EnergyEstimateData['activity']): number | null {
  const values = activity
    .map((row) => row.restingHeartRate)
    .filter((value): value is number => value !== null && value !== undefined)
    .sort((a, b) => a - b)
  return values.length > 0 ? values[Math.floor(values.length / 2)]! : null
}

function workoutForEnergy(workout: EnergyWorkout, restingBpm: number | null, dateOfBirth: string | null) {
  return {
    startedAt: workout.startedAt,
    endedAt: workout.endedAt,
    heartRate:
      workout.avgHeartRate !== null && workout.maxHeartRate !== null && restingBpm !== null && dateOfBirth
        ? {
            avgBpm: workout.avgHeartRate,
            maxBpm: workout.maxHeartRate,
            restingBpm,
            age: ageOn(dateOfBirth, workout.date),
          }
        : null,
    exercises: workout.exercises.map((entry) => ({
      name: entry.name,
      trackingType: entry.trackingType as Parameters<typeof workoutNetKcal>[0]['exercises'][number]['trackingType'],
      sets: entry.sets.map((set) => ({ ...set })),
    })),
  }
}

// Mel, 2026-12-08 — one session's approximate cost above rest, shown when a
// past session is opened. The weight is the one of that day (the last weigh-in
// up to it, else the first ever). null: no weigh-in, or nothing to count.
export function sessionNetKcal(
  workout: EnergyWorkout,
  context: {
    // Oldest first.
    weighIns: EnergyEstimateData['weighIns']
    activity: EnergyEstimateData['activity']
    dateOfBirth: string | null
  },
): number | null {
  const weighIn =
    context.weighIns.filter((log) => log.date <= workout.date).at(-1) ?? context.weighIns[0]
  if (!weighIn) return null
  const restingBpm =
    context.activity.find((row) => row.date === workout.date)?.restingHeartRate ??
    medianRestingBpm(context.activity)
  const kcal = workoutNetKcal(workoutForEnergy(workout, restingBpm, context.dateOfBirth), weighIn.weightKg)
  return kcal > 0 ? kcal : null
}

export function buildEnergyEstimate(data: EnergyEstimateData): EnergyEstimateResponse {
  const { profile, from, to, rangeStart, today } = data
  const missing: EnergyEstimateResponse['missing'] = []
  if (!profile?.heightCm) missing.push('heightCm')
  if (!profile?.dateOfBirth) missing.push('dateOfBirth')
  if (parseSex(profile?.sex) === 'unknown') missing.push('sex')
  if (data.weighIns.length === 0) missing.push('weighIn')
  if (!profile?.heightCm || !profile.dateOfBirth || data.weighIns.length === 0) {
    return { missing, days: [], calibration: null }
  }

  const intake = new Map<string, number>()
  for (const meal of data.meals) intake.set(meal.date, (intake.get(meal.date) ?? 0) + meal.calories)
  const weightByDay = new Map<string, number>()
  // The day's last weigh-in.
  for (const log of data.weighIns) weightByDay.set(log.date, log.weightKg)
  const activityByDay = new Map(data.activity.map((row) => [row.date, row]))
  const referenceWeight = data.weighIns[data.weighIns.length - 1]!.weightKg
  const workoutKcal = new Map<string, number>()
  const workoutOnFoot = new Map<string, number>()
  // A session's heart rate reads against that day's resting one, else the
  // usual one (median of the loaded days).
  const usualResting = medianRestingBpm(data.activity)
  for (const workout of data.workouts) {
    const key = workout.date
    const restingBpm = activityByDay.get(key)?.restingHeartRate ?? usualResting
    const forEnergy = workoutForEnergy(workout, restingBpm, profile.dateOfBirth)
    workoutKcal.set(key, (workoutKcal.get(key) ?? 0) + workoutNetKcal(forEnergy, referenceWeight))
    workoutOnFoot.set(key, (workoutOnFoot.get(key) ?? 0) + workoutOnFootKcal(forEnergy, referenceWeight))
  }
  for (const session of data.watchSessions ?? []) {
    if (session.linkedWorkoutId) continue
    const key = session.date
    const restingBpm = activityByDay.get(key)?.restingHeartRate ?? usualResting
    const forEnergy = {
      kind: session.kind,
      distanceM: session.distanceM,
      steps: session.steps ?? null,
      durationSec: Math.max(0, (Date.parse(session.endAt) - Date.parse(session.startAt)) / 1000),
      heartRate:
        session.avgHeartRate !== null && session.maxHeartRate !== null && restingBpm !== null
          ? {
              avgBpm: session.avgHeartRate,
              maxBpm: session.maxHeartRate,
              restingBpm,
              age: ageOn(profile.dateOfBirth, key),
            }
          : null,
    }
    workoutKcal.set(key, (workoutKcal.get(key) ?? 0) + watchSessionNetKcal(forEnergy, referenceWeight))
    workoutOnFoot.set(key, (workoutOnFoot.get(key) ?? 0) + watchSessionOnFootKcal(forEnergy, referenceWeight, profile.heightCm))
  }

  const inputs: DayInput[] = []
  for (let key = from; key <= to; key = addDays(key, 1)) {
    const watch = activityByDay.get(key)
    inputs.push({
      date: key,
      intakeKcal: intake.has(key) ? intake.get(key)! : null,
      steps: watch?.steps ?? null,
      activeKcal: watch?.activeKcal ?? null,
      totalKcal: watch?.totalKcal ?? null,
      workoutKcal: workoutKcal.get(key) ?? 0,
      workoutOnFootKcal: workoutOnFoot.get(key) ?? 0,
      elevationM: watch?.elevationM ?? null,
      measuredWeightKg: weightByDay.get(key) ?? null,
      partial: key === to && to >= addDays(today, -1),
      intakeComplete: profile.intakeOverrides?.[key] ?? null,
    })
  }
  const result = estimateEnergy(
    {
      heightCm: profile.heightCm,
      dateOfBirth: profile.dateOfBirth,
      sex: parseSex(profile.sex),
      bmrKcal: profile.bmrKcal ?? null,
    },
    inputs,
  )
  const days: EnergyDay[] = result.days
    .filter((day) => day.date >= rangeStart)
    .map((day) => {
      const watch = activityByDay.get(day.date)
      return {
        ...day,
        steps: watch?.steps ?? null,
        sleepMinutes: watch?.sleepMinutes ?? null,
        restingHeartRate: watch?.restingHeartRate ?? null,
      }
    })
  return { missing, days, calibration: result.calibration }
}
