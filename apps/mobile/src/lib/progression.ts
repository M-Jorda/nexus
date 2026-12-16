import type { ExerciseTrackingType, ProgressMetric, ProgressPoint, WorkoutSet } from '@nexus/types';
import { L } from '../i18n';
import { liveLabels } from '../i18n/labels';
import { formatLoad } from './units';

// Port of apps/api/src/lib/progression.ts (FR-31) so the progression screen
// works from the local training mirror, offline. Keep both in step.

interface ProgressSession {
  workoutId: string;
  date: string;
  createdAt: string;
  sets: WorkoutSet[];
}

// Epley is only trusted up to ~10–12 reps (see the API version).
const EPLEY_MAX_REPS = 12;

// Epley, capped at EPLEY_MAX_REPS; a single is its own 1RM. Shared with the
// session-progress series (Accueil / Sport "Force").
export function estimatedOneRepMax(reps: number, weightKg: number): number {
  return reps === 1 ? weightKg : weightKg * (1 + Math.min(reps, EPLEY_MAX_REPS) / 30);
}

const METRIC_BY_TYPE: Record<ExerciseTrackingType, ProgressMetric> = {
  WEIGHT_REPS: 'E1RM_KG',
  BODYWEIGHT_REPS: 'MAX_REPS',
  DURATION: 'MAX_DURATION_SEC',
  DISTANCE: 'BEST_PACE_SEC_PER_KM',
};

export function metricFor(trackingType: ExerciseTrackingType): ProgressMetric {
  return METRIC_BY_TYPE[trackingType];
}

function score(set: WorkoutSet, trackingType: ExerciseTrackingType): [number, number] | null {
  if (set.completedAt === null) {
    return null;
  }
  switch (trackingType) {
    case 'WEIGHT_REPS': {
      const { reps, weightKg } = set;
      if (reps === null || reps < 1 || weightKg === null || weightKg <= 0) {
        return null;
      }
      return [estimatedOneRepMax(reps, weightKg), 0];
    }
    case 'BODYWEIGHT_REPS':
      return set.reps === null || set.reps < 1 ? null : [set.reps, set.weightKg ?? 0];
    case 'DURATION':
      return set.durationSec === null || set.durationSec <= 0 ? null : [set.durationSec, set.weightKg ?? 0];
    case 'DISTANCE': {
      const { distanceM, durationSec } = set;
      if (distanceM === null || durationSec === null || distanceM <= 0 || durationSec <= 0) {
        return null;
      }
      return [durationSec / (distanceM / 1000), distanceM];
    }
    default:
      return null;
  }
}

function isBetter(trackingType: ExerciseTrackingType, a: [number, number], b: [number, number]): boolean {
  if (trackingType === 'DISTANCE') {
    return a[0] < b[0] || (a[0] === b[0] && a[1] > b[1]);
  }
  return a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
}

// One point per workout (its best set), oldest first.
// Mel, 2026-10-23 — only the sets of one variant compare: the normal ones by
// default (a session in « Tempo 3-2-1 » never dips the curve), one variant
// for the coach's records and stalls.
export function buildProgress(
  trackingType: ExerciseTrackingType,
  sessions: ProgressSession[],
  variant: string | null = null,
): ProgressPoint[] {
  const best = new Map<string, { session: ProgressSession; set: WorkoutSet; score: [number, number] }>();
  for (const session of sessions) {
    for (const set of session.sets) {
      if ((set.variant ?? null) !== variant) {
        continue;
      }
      const setScore = score(set, trackingType);
      if (!setScore) {
        continue;
      }
      const current = best.get(session.workoutId);
      if (!current || isBetter(trackingType, setScore, current.score)) {
        best.set(session.workoutId, { session, set, score: setScore });
      }
    }
  }
  return [...best.values()]
    .sort(
      (a, b) =>
        a.session.date.localeCompare(b.session.date) ||
        a.session.createdAt.localeCompare(b.session.createdAt) ||
        a.session.workoutId.localeCompare(b.session.workoutId),
    )
    .map(({ session, set, score: [value] }) => ({
      workoutId: session.workoutId,
      date: session.date,
      value,
      bestSet: set,
    }));
}

// Chart / list label of a metric value: "92,5 kg", "12 reps", "1:30", "5:12 /km".
export function formatMetricValue(metric: ProgressMetric, value: number): string {
  const clock = (seconds: number) => {
    const total = Math.round(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  };
  switch (metric) {
    case 'E1RM_KG':
      return formatLoad(value);
    case 'MAX_REPS':
      return `${value} rep${value > 1 ? 's' : ''}`;
    case 'MAX_DURATION_SEC':
      return clock(value);
    default:
      return `${clock(value)} /km`;
  }
}

export const METRIC_LABELS = liveLabels<ProgressMetric>(
  ['E1RM_KG', 'MAX_REPS', 'MAX_DURATION_SEC', 'BEST_PACE_SEC_PER_KM'],
  (metric) => L().sport.metrics[metric],
);
