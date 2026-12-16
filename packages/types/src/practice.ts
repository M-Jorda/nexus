import { Frequency } from './enums'
import type { Event, Practice, PracticeSocle, Principle, SocleRule } from './entities'
import { addDays, expandOccurrences } from './calendar'
import { computeStreak, weekKey } from './habit-streak'

// Story 27.2 — La Voie, la Terre, computed from already-loaded rows, shared by
// the API (practice-service.ts) and the phone: the socles of the day, their
// streaks, the ones struggling (Eau), the full days and the day's principle.

export const DEFAULT_STEPS_GOAL = 10_000
// How far back the logs are read (streaks, full days, absences).
export const PRACTICE_LOOKBACK_DAYS = 400

export const PRINCIPLES: Array<Omit<Principle, 'number'>> = [
  {
    title: 'Ne pas avoir de pensées malhonnêtes',
    question: 'Où t’es-tu raconté une histoire, aujourd’hui ?',
  },
  {
    title: 'La Voie est dans l’entraînement',
    question: 'Qu’as-tu pratiqué, vraiment, aujourd’hui ?',
  },
  { title: 'S’intéresser à tous les arts', question: 'Qu’as-tu appris hors de ton domaine ?' },
  {
    title: 'Connaître la voie de tous les métiers',
    question: 'Qu’as-tu compris du métier de quelqu’un d’autre ?',
  },
  {
    title: 'Distinguer le gain de la perte',
    question: 'Qu’est-ce qui t’a fait gagner, et perdre, du temps ?',
  },
  {
    title: 'Développer son jugement intuitif',
    question: 'Quelle décision as-tu prise à l’instinct — était-elle juste ?',
  },
  {
    title: 'Percevoir ce qui ne se voit pas',
    question: 'Qu’as-tu remarqué que les autres n’ont pas vu ?',
  },
  {
    title: 'Prêter attention aux détails',
    question: 'Quel petit détail as-tu soigné — ou négligé ?',
  },
  {
    title: 'Ne rien faire d’inutile',
    question: 'Qu’as-tu fait d’inutile aujourd’hui, à couper demain ?',
  },
]

export function principleOf(day: string): Principle {
  const index = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000) % PRINCIPLES.length
  return { number: index + 1, ...PRINCIPLES[index]! }
}

export interface PracticeSocleRow {
  id: string
  name: string
  required: boolean
  autoRule: string | null
  minimal: string | null
  // The day it was created (a socle younger than two days is never struggling).
  createdDay: string
  // Mel, 2026-10-10 — done N times a week (null: every day).
  timesPerWeek?: number | null
}

// Distinct days done per ISO week.
function daysPerWeek(own: ReadonlyArray<{ date: string; completed: boolean }>): Map<string, number> {
  const days = new Map<string, Set<string>>()
  for (const log of own) {
    if (!log.completed) continue
    const week = weekKey(log.date)
    days.set(week, (days.get(week) ?? new Set()).add(log.date))
  }
  return new Map([...days].map(([week, set]) => [week, set.size]))
}

// Weeks in a row at the target: back from this week if it's already met,
// else from last week (this one is still in play).
function weeklyStreak(byWeek: Map<string, number>, day: string, target: number): number {
  const met = (key: string) => (byWeek.get(weekKey(key)) ?? 0) >= target
  let cursor = met(day) ? day : addDays(day, -7)
  let streak = 0
  while (met(cursor)) {
    streak += 1
    cursor = addDays(cursor, -7)
  }
  return streak
}

export interface PracticeData {
  day: string
  // Required first, then oldest first.
  socles: readonly PracticeSocleRow[]
  // The socles' logs of the last PRACTICE_LOOKBACK_DAYS days (with today's
  // automatic checks already applied).
  logs: ReadonlyArray<{ habitId: string; date: string; completed: boolean }>
  // Today's steps (null: none read) and goal; a set done today.
  steps: number | null
  stepsGoal: number
  workoutDone: boolean
  examenDone: boolean
  // Absences (events of kind "absence") starting by today: they pause the Terre.
  absences: readonly Event[]
  // Learnings per socle (cards linked to it).
  learnings: Readonly<Record<string, number>>
}

// The socles whose rule is met today: logged done by themselves (never
// unchecked — Mel may have checked it by hand).
export function autoCheckedSocles(data: Pick<PracticeData, 'socles' | 'steps' | 'stepsGoal' | 'workoutDone'>): string[] {
  const stepsMet = (data.steps ?? 0) >= data.stepsGoal
  return data.socles
    .filter((socle) => (socle.autoRule === 'steps' && stepsMet) || (socle.autoRule === 'workout' && data.workoutDone))
    .map((socle) => socle.id)
}

export function buildPractice(data: PracticeData): Practice {
  const { day } = data
  // Mel, 2026-09-27: an absence (trip, away) pauses the Terre — its days
  // neither break nor extend the streak, and never trigger the Eau.
  const away = new Set<string>()
  for (const occurrence of expandOccurrences(
    data.absences.map((event) => ({ ...event, color: null })),
    addDays(day, -PRACTICE_LOOKBACK_DAYS),
    day,
  )) {
    for (let key = occurrence.start; key <= occurrence.end; key = addDays(key, 1)) away.add(key)
  }
  const doneOn = (own: PracticeData['logs'], key: string) => own.some((log) => log.completed && log.date === key)

  const socles: PracticeSocle[] = data.socles.map((socle) => {
    const own = data.logs.filter((log) => log.habitId === socle.id)
    const perWeek = socle.timesPerWeek ?? null
    if (perWeek) {
      // N times a week: done today or not, the week's count, weeks in a row;
      // never chased by the Eau after two days off.
      const byWeek = daysPerWeek(own)
      return {
        habitId: socle.id,
        name: socle.name,
        required: socle.required,
        autoRule: (socle.autoRule as SocleRule | null) ?? null,
        done: doneOn(own, day),
        streak: weeklyStreak(byWeek, day, perWeek),
        progress: socle.autoRule === 'steps' ? { value: data.steps ?? 0, goal: data.stepsGoal } : null,
        minimal: socle.minimal,
        struggling: false,
        learnings: data.learnings[socle.id] ?? 0,
        timesPerWeek: perWeek,
        week: { done: byWeek.get(weekKey(day)) ?? 0, target: perWeek },
      }
    }
    // Eau: two missed days in a row (for a required socle that existed then —
    // a secondary one is never chased).
    const struggling =
      socle.required &&
      !away.has(addDays(day, -1)) &&
      !away.has(addDays(day, -2)) &&
      socle.createdDay <= addDays(day, -2) &&
      !doneOn(own, addDays(day, -1)) &&
      !doneOn(own, addDays(day, -2))
    return {
      habitId: socle.id,
      name: socle.name,
      required: socle.required,
      autoRule: (socle.autoRule as SocleRule | null) ?? null,
      done: doneOn(own, day),
      streak: computeStreak(own, Frequency.DAILY),
      progress: socle.autoRule === 'steps' ? { value: data.steps ?? 0, goal: data.stepsGoal } : null,
      minimal: socle.minimal,
      struggling,
      learnings: data.learnings[socle.id] ?? 0,
      timesPerWeek: null,
      week: null,
    }
  })

  // Full days: every required socle done. Counted back from today if today
  // is already complete, else from yesterday (today is still in play).
  // A socle done N times a week isn't due every day: not in a full day.
  const required = new Set(
    data.socles.filter((socle) => socle.required && !socle.timesPerWeek).map((socle) => socle.id),
  )
  const doneByDay = new Map<string, number>()
  for (const log of data.logs) {
    if (!log.completed || !required.has(log.habitId)) continue
    doneByDay.set(log.date, (doneByDay.get(log.date) ?? 0) + 1)
  }
  const complete = (key: string) => required.size > 0 && (doneByDay.get(key) ?? 0) >= required.size
  let cursor = complete(day) ? day : addDays(day, -1)
  let fullDaysStreak = 0
  while (complete(cursor) || away.has(cursor)) {
    if (complete(cursor)) fullDaysStreak += 1
    cursor = addDays(cursor, -1)
  }

  return { date: day, socles, fullDaysStreak, principle: principleOf(day), examenDone: data.examenDone }
}
