import {
  sectionMode,
  setsAlike,
  type BestSet,
  type WorkoutExercise,
  type WorkoutLog,
  type WorkoutSet,
} from '@nexus/types';
import { L } from '../../../i18n';
import { formatDate, formatNumber } from '../../../i18n/format';
import { buildProgress } from '../../../lib/progression';
import { formatWorkoutSet, sessionDurationSeconds } from '../../../lib/training-format';
import { formatLoad, loadText, toUnit, weightUnit, withLoadUnit } from '../../../lib/units';

// Story 30.5 — the recap's texts (pure: no React, no database).

// The best done set, exactly as the records and curves pick it.
export const bestSet: BestSet = (trackingType, sets, variant) => {
  const [point] = buildProgress(trackingType, [{ workoutId: '', date: '', createdAt: '', sets }], variant);
  return point ? { value: point.value, set: point.bestSet } : null;
};

// One of several alike sets: « 8 · 5 kg », else as the sets are written.
function alikeText(set: WorkoutSet, entry: WorkoutExercise): string {
  return withLoadUnit(entry.exercise.settings?.loadUnit, () => alikeInUnit(set, entry));
}

function alikeInUnit(set: WorkoutSet, entry: WorkoutExercise): string {
  const type = entry.exercise.trackingType;
  const mode = sectionMode(entry.section);
  const reps = type === 'WEIGHT_REPS' || type === 'BODYWEIGHT_REPS';
  if (mode !== 'standard' || !reps || set.reps === null || set.durationSec || set.distanceM || set.elevationM) {
    return formatWorkoutSet(set, type, mode);
  }
  const load = !set.weightKg
    ? null
    : set.weightKg < 0
      ? L().sport.format.assisted(loadText(-set.weightKg))
      : formatLoad(set.weightKg);
  return [String(set.reps), load, set.variant].filter(Boolean).join(' · ');
}

// An exercise's line: « 4 × 8 · 5 kg » when its sets are alike, else its best
// one; null when nothing was done.
export function entrySummary(entry: WorkoutExercise): string | null {
  const done = entry.sets.filter((set) => set.completedAt !== null);
  if (done.length === 0) return null;
  if (setsAlike(done)) return `${done.length} × ${alikeText(done[0]!, entry)}`;
  const mode = sectionMode(entry.section);
  const type = entry.exercise.trackingType;
  let best: WorkoutSet | undefined;
  if (mode === 'skill') {
    best = [...done].sort((a, b) => (b.holdSec ?? 0) - (a.holdSec ?? 0))[0];
  } else {
    // The normal sets first, else a variant's.
    const variants = [null, ...done.flatMap((set) => (set.variant ? [set.variant] : []))];
    for (const variant of variants) {
      best = bestSet(type, done, variant)?.set;
      if (best) break;
    }
  }
  return withLoadUnit(entry.exercise.settings?.loadUnit, () => formatWorkoutSet(best ?? done[0]!, type, mode));
}

const clock = (value: string) => formatDate(value, { hour: '2-digit', minute: '2-digit' });

// « mar. 8 déc. · 18:12 – 19:04 ».
export function sessionWhen(workout: WorkoutLog, todayKey: string): string {
  const sameYear = workout.date.slice(0, 4) === todayKey.slice(0, 4);
  const day = formatDate(new Date(`${workout.date}T12:00:00`), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  return workout.startedAt && workout.endedAt
    ? `${day} · ${clock(workout.startedAt)} – ${clock(workout.endedAt)}`
    : day;
}

export const minutesOf = (workout: WorkoutLog): number | null => {
  const seconds = sessionDurationSeconds(workout);
  return seconds === null ? null : Math.round(seconds / 60);
};

// A volume in the unit shown; tonnes from 1000 kg.
export function volumeParts(volumeKg: number): { value: string; unit: string } {
  return weightUnit() === 'kg' && volumeKg >= 1000
    ? { value: formatNumber(volumeKg / 1000, 1), unit: L().sport.recap.tonnes }
    : { value: formatNumber(Math.round(toUnit(volumeKg))), unit: weightUnit() };
}

// « +3 », « −3 », « = ».
export const signed = (delta: number): string => (delta === 0 ? '=' : `${delta > 0 ? '+' : '−'}${Math.abs(delta)}`);
