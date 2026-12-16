import {
  chainedProgress,
  entryCountsInProgress,
  excludedFromProgress,
  fourWeekChange,
  type SessionMarks,
  type WorkoutLog,
  type WorkoutSet,
} from '@nexus/types';
import { buildProgress, estimatedOneRepMax } from './progression';
import { isInProgress } from './training-format';

// Session progress per routine (Story 15.4, DL-V2-10/16/17): computed on the
// phone from the local workout trees, so it works offline. A routine = the
// sessions sharing a name. Only finished sessions with a completed set count.

export type SessionMeasure = 'volume' | 'force' | 'percent';

export interface SessionPoint {
  workoutId: string;
  date: string;
  createdAt: string; // tie-break for sessions on the same day
  value: number;
}

export interface RoutineSeries {
  name: string; // as last written by Mel
  points: SessionPoint[]; // oldest → newest
  // Every session's, for the 4-week trend (the chart draws `points`).
  all?: SessionPoint[];
}

// Mel, 2026-11-30 — « on ne voit pas l'évolution si elle est faible; 0.78 % en
// vert est plus visible »: a routine's change in %, said beside its name —
// since the session before (volume, force), or its level since its first
// session (percent, already a %). null: a single session.
export function routineChange(routine: RoutineSeries, measure: SessionMeasure): number | null {
  const points = routine.points;
  const last = points[points.length - 1];
  if (!last) return null;
  if (measure === 'percent') return points.length < 2 ? null : last.value;
  const previous = points[points.length - 2];
  if (!previous || previous.value === 0) return null;
  return ((last.value - previous.value) / Math.abs(previous.value)) * 100;
}

const MAX_ROUTINES = 5;
const MAX_SESSIONS = 8;

function routineKey(name: string): string {
  return name.trim().toLocaleLowerCase('fr-FR');
}

function isDone(workout: WorkoutLog): boolean {
  return (
    !isInProgress(workout) && workout.exercises.some((entry) => entry.sets.some((set) => set.completedAt !== null))
  );
}

// Σ kg × reps over completed sets of weight + reps exercises.
export function sessionVolume(workout: WorkoutLog): number {
  let total = 0;
  for (const entry of workout.exercises) {
    if (entry.exercise.trackingType !== 'WEIGHT_REPS' || excludedFromProgress(entry.section)) continue;
    for (const set of entry.sets) {
      if (set.completedAt === null || set.reps === null || set.reps < 1) continue;
      if (set.weightKg === null || set.weightKg <= 0) continue;
      total += set.weightKg * set.reps;
    }
  }
  return total;
}

// Mean over the session's weight + reps exercises of each one's best
// estimated 1RM; null when the session has none.
function sessionForce(workout: WorkoutLog): number | null {
  const bests: number[] = [];
  for (const entry of workout.exercises) {
    if (entry.exercise.trackingType !== 'WEIGHT_REPS' || excludedFromProgress(entry.section)) continue;
    let best = 0;
    for (const set of entry.sets) {
      if (set.completedAt === null || set.reps === null || set.reps < 1) continue;
      if (set.weightKg === null || set.weightKg <= 0) continue;
      best = Math.max(best, estimatedOneRepMax(set.reps, set.weightKg));
    }
    if (best > 0) bests.push(best);
  }
  return bests.length > 0 ? bests.reduce((sum, value) => sum + value, 0) / bests.length : null;
}

function byDate(a: WorkoutLog, b: WorkoutLog): number {
  return a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);
}

// Each exercise's best of the session, as its progression screen reads it.
function sessionMarks(workout: WorkoutLog): SessionMarks {
  const marks: Array<SessionMarks['marks'][number]> = [];
  // An exercise done twice (two sessions condensed) is one mark, its best set.
  const setsOf = new Map<string, { entry: WorkoutLog['exercises'][number]; sets: WorkoutSet[] }>();
  for (const entry of workout.exercises) {
    if (!entryCountsInProgress(entry.section, entry.exercise.name)) continue;
    const sets = entry.sets.filter((set) => set.completedAt !== null);
    const held = setsOf.get(entry.exercise.id);
    if (held) held.sets.push(...sets);
    else setsOf.set(entry.exercise.id, { entry, sets });
  }
  for (const { entry, sets } of setsOf.values()) {
    const [point] = buildProgress(entry.exercise.trackingType, [
      { workoutId: workout.id, date: workout.date, createdAt: workout.createdAt, sets },
    ]);
    if (point) {
      marks.push({
        exerciseId: entry.exercise.id,
        value: point.value,
        lowerIsBetter: entry.exercise.trackingType === 'DISTANCE',
      });
    }
  }
  return { id: workout.id, routine: routineKey(workout.name), marks };
}

// Up to five routines (most recently trained first), each with its last
// eight sessions (oldest → newest) valued in `measure`.
export function routineSeries(workouts: WorkoutLog[], measure: SessionMeasure): RoutineSeries[] {
  const done = workouts.filter(isDone);
  // Mel, 2026-10-21 — % is every exercise against its own last session
  // (@nexus/types chainedProgress), not the weighted ones' volume.
  const levels =
    measure === 'percent'
      ? chainedProgress(
          [...done]
            .sort(byDate)
            .filter((workout) => routineKey(workout.name))
            .map(sessionMarks),
        )
      : null;
  const groups = new Map<string, WorkoutLog[]>();
  for (const workout of done) {
    const key = routineKey(workout.name);
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(workout);
    else groups.set(key, [workout]);
  }

  const series: Array<RoutineSeries & { last: string }> = [];
  for (const sessions of groups.values()) {
    sessions.sort(byDate);
    const points: SessionPoint[] = [];
    for (const workout of sessions) {
      let value: number | null;
      if (measure === 'volume') {
        const volume = sessionVolume(workout);
        value = volume > 0 ? volume : null;
      } else if (measure === 'force') {
        value = sessionForce(workout);
      } else {
        value = levels?.get(workout.id) ?? null;
      }
      if (value !== null)
        points.push({ workoutId: workout.id, date: workout.date, createdAt: workout.createdAt, value });
    }
    const latest = sessions[sessions.length - 1]!;
    if (points.length > 0) {
      series.push({ name: latest.name.trim(), points: points.slice(-MAX_SESSIONS), all: points, last: latest.date });
    }
  }
  return series
    .sort((a, b) => b.last.localeCompare(a.last))
    .slice(0, MAX_ROUTINES)
    .map(({ name, points, all }) => ({ name, points, all }));
}

interface Headline {
  routine: string;
  // % change of the last 4 weeks vs the 4 before (or vs the previous
  // session without them; for the percent measure, the level since the
  // routine's first session).
  change: number;
  // `change` reads the 4-week trend.
  trend?: boolean;
  // The latest session is its routine's first one: nothing to compare yet.
  first: boolean;
}

function newer(a: SessionPoint, b: SessionPoint): boolean {
  return a.date > b.date || (a.date === b.date && a.createdAt > b.createdAt);
}

function latestOf(series: RoutineSeries[], minPoints: number): { routine: RoutineSeries; point: SessionPoint } | null {
  let latest: { routine: RoutineSeries; point: SessionPoint } | null = null;
  for (const routine of series) {
    if (routine.points.length < minPoints) continue;
    const point = routine.points[routine.points.length - 1]!;
    if (!latest || newer(point, latest.point)) latest = { routine, point };
  }
  return latest;
}

// The most recently trained routine that can be compared (≥ 2 sessions):
// its last 4 weeks vs the 4 before (Mel, 2026-10-21: one session to the next
// swings with sleep and meals, a month says the trend), else its last
// session vs the previous one, in %. A brand-new routine does not hide real
// changes elsewhere; alone, it reads as "1re séance".
export function headline(series: RoutineSeries[], today: string): Headline | null {
  const comparable = latestOf(series, 2);
  if (comparable) {
    const points = comparable.routine.points;
    const trend = fourWeekChange(comparable.routine.all ?? points, today);
    if (trend !== null) return { routine: comparable.routine.name, change: trend, first: false, trend: true };
    const previous = points[points.length - 2]!;
    const change =
      previous.value === 0 ? 0 : ((comparable.point.value - previous.value) / Math.abs(previous.value)) * 100;
    return { routine: comparable.routine.name, change, first: false };
  }
  const only = latestOf(series, 1);
  return only ? { routine: only.routine.name, change: 0, first: true } : null;
}

// Percent measure: the latest session's level since its routine's first
// measured session.
export function percentHeadline(series: RoutineSeries[]): Headline | null {
  const latest = latestOf(series, 1);
  if (!latest) return null;
  return { routine: latest.routine.name, change: latest.point.value, first: latest.routine.points.length < 2 };
}
