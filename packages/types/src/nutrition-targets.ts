import type { NutritionTargets, PersonalInfo } from './entities'

// Mel, 2026-12-03 — « j'ai changé le goal de calories et ça change pour tous
// les repas ; je veux que ça ne change que pour les jours après le
// changement »: the goals left behind are kept, each with the last day it
// held (`until`, YYYY-MM-DD), oldest first; the profile's nutritionTargets
// is the goal from the day after the last `until` on.
export interface TargetsPeriod {
  until: string
  targets: NutritionTargets
}

// About two years of weekly changes.
export const MAX_TARGETS_HISTORY = 120

function dayBefore(key: string): string {
  const date = new Date(`${key}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() - 1)
  return date.toISOString().slice(0, 10)
}

function sameTargets(a: NutritionTargets, b: NutritionTargets): boolean {
  return a.calories === b.calories && a.protein === b.protein && a.carbs === b.carbs && a.fat === b.fat
}

// The history once `previous` gives way to `next` from the day `from` on.
// Changed again the same day: the goal that held the day before is already
// kept, the one set in between never held a whole day.
export function withTargetsChange(
  history: readonly TargetsPeriod[] | undefined,
  previous: NutritionTargets | null,
  next: NutritionTargets,
  from: string,
): TargetsPeriod[] {
  const kept = [...(history ?? [])]
  if (!previous || sameTargets(previous, next)) return kept
  const until = dayBefore(from)
  const last = kept[kept.length - 1]
  if (last && last.until >= until) return kept
  return [...kept, { until, targets: previous }].slice(-MAX_TARGETS_HISTORY)
}

// The goal that held on `date` (YYYY-MM-DD).
export function targetsOn(
  profile: { nutritionTargets: NutritionTargets | null; personalInfo: PersonalInfo | null } | null | undefined,
  date: string,
): NutritionTargets | null {
  if (!profile) return null
  const period = (profile.personalInfo?.targetsHistory ?? []).find((candidate) => candidate.until >= date)
  return period?.targets ?? profile.nutritionTargets
}
