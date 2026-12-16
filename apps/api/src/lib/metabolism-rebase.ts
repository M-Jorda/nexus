import type { NutritionTargets } from '@nexus/types'

// Mel, 2026-10-06 — the resting metabolism follows the weight: each Sunday it
// moves by 10 kcal per kg between the week's mean weight and the weight it was
// set at (Mifflin-St Jeor's weight term, the same for women and men). Added to
// Mel's own figure rather than recomputed from the formula, so a metabolism
// tuned on the scale keeps its tuning. The deficit stays; the calories follow
// it, and the macros keep their share of them.

export const KCAL_PER_KG_OF_BODY_WEIGHT = 10

// The day's last weigh-in counts, as everywhere else.
export function weekMeanWeight(
  logs: Array<{ date: string; weightKg: number; createdAt: Date }>,
): number | null {
  const lastOfDay = new Map<string, { weightKg: number; createdAt: Date }>()
  for (const log of logs) {
    const kept = lastOfDay.get(log.date)
    if (!kept || log.createdAt >= kept.createdAt) lastOfDay.set(log.date, log)
  }
  if (lastOfDay.size === 0) return null
  const sum = [...lastOfDay.values()].reduce((total, log) => total + log.weightKg, 0)
  return Math.round((sum / lastOfDay.size) * 10) / 10
}

export interface RebaseInput {
  bmrKcal: number
  // The weight the metabolism was set at.
  bmrWeightKg: number
  // Positive: a deficit; negative: a surplus; null: none chosen.
  dailyDeficitKcal: number | null
  targets: NutritionTargets | null
}

export interface RebaseResult {
  bmrKcal: number
  bmrWeightKg: number
  // Only when there was a deficit to keep and targets to move.
  targets: NutritionTargets | null
}

// null: nothing to change (no weight, the same weight to the 10th).
export function rebaseMetabolism(input: RebaseInput, meanKg: number | null): RebaseResult | null {
  if (meanKg === null || Math.abs(meanKg - input.bmrWeightKg) < 0.1) return null
  const bmrKcal = Math.round(
    input.bmrKcal + KCAL_PER_KG_OF_BODY_WEIGHT * (meanKg - input.bmrWeightKg),
  )
  // Same bounds as updatePersonalInfoSchema.bmrKcal.
  if (bmrKcal < 800 || bmrKcal > 5_000) return null

  let targets: NutritionTargets | null = null
  if (input.targets && input.dailyDeficitKcal !== null && input.targets.calories > 0) {
    const calories = bmrKcal - input.dailyDeficitKcal
    const ratio = calories / input.targets.calories
    targets = {
      calories,
      protein: Math.round(input.targets.protein * ratio),
      carbs: Math.round(input.targets.carbs * ratio),
      fat: Math.round(input.targets.fat * ratio),
    }
  }
  return { bmrKcal, bmrWeightKg: meanKg, targets }
}
