import type { ExerciseTrackingType } from '@prisma/client'
import type { ProgressMetric, ProgressPoint, WorkoutSet } from '@nexus/types'

interface ProgressSession {
  workoutId: string
  date: string
  createdAt: string
  sets: WorkoutSet[]
}

// Epley is only trusted up to ~10–12 reps; beyond that a light endurance
// set would out-"e1RM" a genuinely heavy one (20 kg × 100 -> 86.7 kg).
// Capping keeps high-rep sets on the chart without letting them dominate.
const EPLEY_MAX_REPS = 12

const METRIC_BY_TYPE: Record<ExerciseTrackingType, ProgressMetric> = {
  WEIGHT_REPS: 'E1RM_KG',
  BODYWEIGHT_REPS: 'MAX_REPS',
  DURATION: 'MAX_DURATION_SEC',
  DISTANCE: 'BEST_PACE_SEC_PER_KM',
}

export function metricFor(trackingType: ExerciseTrackingType): ProgressMetric {
  return METRIC_BY_TYPE[trackingType]
}

// A set's comparable score, or null when the set says nothing about
// progress: planned (never performed), a failed 0-rep attempt, a
// non-positive duration, or missing the metric its type needs. Scores are
// tuples [primary, tie-break]; `value` is always score[0]. Tie-breaks:
// bodyweight reps and holds -> heavier added load, pace -> longer distance.
function score(set: WorkoutSet, trackingType: ExerciseTrackingType): [number, number] | null {
  if (set.completedAt === null) {
    return null
  }
  switch (trackingType) {
    case 'WEIGHT_REPS': {
      const { reps, weightKg } = set
      if (reps === null || reps < 1 || weightKg === null || weightKg <= 0) {
        return null
      }
      // Epley overestimates a true single: a 1-rep set is its own 1RM.
      return [reps === 1 ? weightKg : weightKg * (1 + Math.min(reps, EPLEY_MAX_REPS) / 30), 0]
    }
    case 'BODYWEIGHT_REPS': {
      if (set.reps === null || set.reps < 1) {
        return null
      }
      // Negative weightKg is assistance, so it naturally ranks below
      // unassisted (0) and weighted (> 0) sets at equal reps.
      return [set.reps, set.weightKg ?? 0]
    }
    case 'DURATION':
      return set.durationSec === null || set.durationSec <= 0
        ? null
        : [set.durationSec, set.weightKg ?? 0]
    case 'DISTANCE': {
      const { distanceM, durationSec } = set
      // A 0 s duration would be a 0 s/km pace that beats every real run.
      if (distanceM === null || durationSec === null || distanceM <= 0 || durationSec <= 0) {
        return null
      }
      return [durationSec / (distanceM / 1000), distanceM]
    }
  }
}

function isBetter(
  trackingType: ExerciseTrackingType,
  a: [number, number],
  b: [number, number],
): boolean {
  // Pace: seconds per km, lower is faster; at equal pace the longer effort
  // is the more representative best.
  if (trackingType === 'DISTANCE') {
    return a[0] < b[0] || (a[0] === b[0] && a[1] > b[1])
  }
  return a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])
}

// One point per workout (an exercise done twice in a session — e.g. a
// superset revisit — counts once, with its overall best set), oldest first.
export function buildProgress(
  trackingType: ExerciseTrackingType,
  sessions: ProgressSession[],
): ProgressPoint[] {
  const best = new Map<
    string,
    { session: ProgressSession; set: WorkoutSet; score: [number, number] }
  >()

  for (const session of sessions) {
    for (const set of session.sets) {
      const setScore = score(set, trackingType)
      if (!setScore) {
        continue
      }
      const current = best.get(session.workoutId)
      if (!current || isBetter(trackingType, setScore, current.score)) {
        best.set(session.workoutId, { session, set, score: setScore })
      }
    }
  }

  return [...best.values()]
    .sort(
      (a, b) =>
        a.session.date.localeCompare(b.session.date) ||
        a.session.createdAt.localeCompare(b.session.createdAt) ||
        // Same instant (e.g. one sync batch): any stable order beats Map
        // insertion order, which follows DB row order.
        a.session.workoutId.localeCompare(b.session.workoutId),
    )
    .map(({ session, set, score: [value] }) => ({
      workoutId: session.workoutId,
      date: session.date,
      value,
      bestSet: set,
    }))
}
