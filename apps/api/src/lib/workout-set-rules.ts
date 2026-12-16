import type { ExerciseTrackingType } from '@prisma/client'
import { sectionMode } from '@nexus/types'

type Metric = 'reps' | 'weightKg' | 'durationSec' | 'distanceM' | 'elevationM' | 'rpe'

type SetMetrics = { [K in Metric]?: number | null | undefined } & {
  holdSec?: number | null | undefined
  completedAt?: string | null | undefined
}

interface Rule {
  allowed: readonly Metric[]
  // Negative weightKg means assistance (band, machine) — only meaningful
  // when the athlete's own bodyweight is the base load.
  allowsNegativeWeight: boolean
}

const METRICS: readonly Metric[] = ['reps', 'weightKg', 'durationSec', 'distanceM', 'elevationM', 'rpe']

// Mel, 2026-09-29: any exercise may log any field (a load on a hold, a time
// on a lift…) and its type may change once used (values moved between
// fields); the type only sets the fields shown first. A completed set needs
// at least one value — a planned set pre-filled by "Refaire" (Story 12.4)
// may still be empty.
const RULES: Record<ExerciseTrackingType, Rule> = {
  WEIGHT_REPS: { allowed: METRICS, allowsNegativeWeight: false },
  BODYWEIGHT_REPS: { allowed: METRICS, allowsNegativeWeight: true },
  DURATION: { allowed: METRICS, allowsNegativeWeight: true },
  DISTANCE: { allowed: METRICS, allowsNegativeWeight: false },
}
const VALUES = ['reps', 'weightKg', 'durationSec', 'distanceM', 'elevationM', 'holdSec'] as const

function isSet(value: number | null | undefined): value is number {
  return value !== null && value !== undefined
}

// Returns null when valid, otherwise a reason naming the offending field
// (surfaced in the 400 INVALID_SET_FOR_EXERCISE message). Pure on purpose:
// shared by the online PUT /workouts path and the Story 12.3 sync path.
// Story 30.2: in a warm-up or stretches (`section`), a check needs no value.
export function validateSetForTrackingType(
  set: SetMetrics,
  trackingType: ExerciseTrackingType,
  section: string | null = null,
): string | null {
  const rule = RULES[trackingType]

  for (const metric of METRICS) {
    if (isSet(set[metric]) && !rule.allowed.includes(metric)) {
      return `${metric} is not allowed for ${trackingType} exercises`
    }
  }

  if (isSet(set.weightKg) && set.weightKg < 0 && !rule.allowsNegativeWeight) {
    return `weightKg cannot be negative for ${trackingType} exercises`
  }

  const completed = set.completedAt !== null && set.completedAt !== undefined
  if (completed && sectionMode(section) !== 'list' && !VALUES.some((metric) => isSet(set[metric]))) {
    return 'a completed set needs at least one value'
  }

  return null
}
