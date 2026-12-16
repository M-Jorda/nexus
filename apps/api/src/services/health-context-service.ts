import type { PrismaClient } from '@prisma/client'
import { HEALTH_WINDOW_DAYS, type HealthData, type NutritionTargets, type PersonalInfo } from '@nexus/types'
import { dayKey as day } from '../lib/day-keys.js'

// Story 16.1 (FR-41): the chat answers questions like "pourquoi mon poids
// stagne ?" — so besides the notes it retrieves, the model always gets a
// compact summary of the last weeks of health data. Plain text, a few KB at
// most: cheap for Gemini, and readable in a job log when debugging.

// Shared with the phone (Story 27.3): @nexus/types coach-trends.ts.
export { HEALTH_WINDOW_DAYS }
export type { HealthData }

function windowStart(today: Date, days: number): Date {
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()))
  start.setUTCDate(start.getUTCDate() - (days - 1))
  return start
}

export async function loadHealthData(
  prisma: PrismaClient,
  userId: string,
  today: Date,
): Promise<HealthData> {
  const since = windowStart(today, HEALTH_WINDOW_DAYS)
  const [user, meals, weighIns, workouts, activity] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { nutritionTargets: true, personalInfo: true } }),
    prisma.mealEntry.findMany({
      where: { userId, date: { gte: since } },
      select: { date: true, calories: true, protein: true, carbs: true, fat: true },
    }),
    // Twice the window: a stall is only visible against the weeks before.
    prisma.weightLog.findMany({
      where: { userId, date: { gte: windowStart(today, HEALTH_WINDOW_DAYS * 2) } },
      select: { date: true, weightKg: true },
      orderBy: { date: 'asc' },
    }),
    prisma.workoutLog.findMany({
      where: { userId, date: { gte: since } },
      orderBy: { date: 'asc' },
      select: {
        date: true,
        name: true,
        perceivedEffort: true,
        exercises: {
          orderBy: { position: 'asc' },
          select: { exercise: { select: { name: true } }, sets: { select: { completedAt: true } } },
        },
      },
    }),
    prisma.dailyActivity.findMany({
      where: { userId, date: { gte: since } },
      select: {
        date: true,
        steps: true,
        sleepMinutes: true,
        activeKcal: true,
        // Mel, 2026-09-30 — the night's deep sleep and blood oxygen.
        deepSleepMinutes: true,
        spo2Avg: true,
        spo2Min: true,
      },
      orderBy: { date: 'asc' },
    }),
  ])

  return {
    targets: (user?.nutritionTargets as NutritionTargets | null) ?? null,
    targetsHistory: (user?.personalInfo as PersonalInfo | null)?.targetsHistory ?? [],
    meals,
    weighIns,
    workouts: workouts.map((workout) => ({
      date: workout.date,
      name: workout.name,
      perceivedEffort: workout.perceivedEffort,
      exercises: workout.exercises.map((entry) => ({
        name: entry.exercise.name,
        completedSets: entry.sets.filter((set) => set.completedAt !== null).length,
      })),
    })),
    activity,
  }
}

function formatSleep(minutes: number): string {
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}`
}

// Returns '' when there is no health data at all, so the caller can tell
// "nothing to answer from" apart from "no relevant note".
export function formatHealthContext(data: HealthData): string {
  const sections: string[] = []

  if (data.targets) {
    const t = data.targets
    sections.push(
      `Objectifs quotidiens : ${t.calories} kcal, protéines ${t.protein} g, glucides ${t.carbs} g, lipides ${t.fat} g.`,
    )
  }

  const byDay = new Map<string, { calories: number; protein: number; carbs: number; fat: number }>()
  for (const meal of data.meals) {
    const key = day(meal.date)
    const total = byDay.get(key) ?? { calories: 0, protein: 0, carbs: 0, fat: 0 }
    total.calories += meal.calories
    total.protein += meal.protein
    total.carbs += meal.carbs
    total.fat += meal.fat
    byDay.set(key, total)
  }
  if (byDay.size > 0) {
    const lines = [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([date, t]) =>
          `- ${date} : ${Math.round(t.calories)} kcal, P ${Math.round(t.protein)} g, G ${Math.round(t.carbs)} g, L ${Math.round(t.fat)} g`,
      )
    sections.push(
      `Repas saisis (totaux par jour, jours sans saisie absents) :\n${lines.join('\n')}`,
    )
  }

  if (data.weighIns.length > 0) {
    const lines = data.weighIns.map((w) => `- ${day(w.date)} : ${w.weightKg.toFixed(1)} kg`)
    sections.push(`Pesées :\n${lines.join('\n')}`)
  }

  if (data.workouts.length > 0) {
    const lines = data.workouts.map((w) => {
      const effort = w.perceivedEffort !== null ? `, effort ${w.perceivedEffort}/10` : ''
      const exercises = w.exercises
        .filter((e) => e.completedSets > 0)
        .map((e) => `${e.name} ×${e.completedSets}`)
        .join(', ')
      return `- ${day(w.date)} : ${w.name}${effort}${exercises ? ` — ${exercises}` : ''}`
    })
    sections.push(`Séances (séries faites par exercice) :\n${lines.join('\n')}`)
  }

  const activityLines = data.activity
    .filter((a) => a.steps !== null || a.sleepMinutes !== null)
    .map((a) => {
      const parts = [
        a.steps !== null ? `${a.steps} pas` : null,
        a.sleepMinutes !== null ? `sommeil ${formatSleep(a.sleepMinutes)}` : null,
        a.activeKcal !== null ? `${Math.round(a.activeKcal)} kcal actives` : null,
        a.deepSleepMinutes != null ? `sommeil profond ${a.deepSleepMinutes} min` : null,
        a.spo2Avg != null ? `SpO2 nuit ${Math.round(a.spo2Avg)} % (min ${Math.round(a.spo2Min ?? a.spo2Avg)} %)` : null,
      ].filter(Boolean)
      return `- ${day(a.date)} : ${parts.join(', ')}`
    })
  if (activityLines.length > 0) {
    sections.push(`Montre :\n${activityLines.join('\n')}`)
  }

  return sections.join('\n\n')
}
