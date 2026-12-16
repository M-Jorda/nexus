import { sectionMode, type WorkoutExercise, type WorkoutSet } from '@nexus/types';
import { formatDecimalInput, formatDurationInput, formatWorkoutSet } from '../../../lib/training-format';
import type { EntryPlan } from '../../../lib/training-prefs';
import { toLoad, weightUnit, withLoadUnit } from '../../../lib/units';
import { L } from '../../../i18n';

// A set in a few characters, for the pills: "12×10", "0:45", else in full.
// Loads are shown in the exercise's own unit (story 32.1).
export const shortSet = (set: WorkoutSet, entry: WorkoutExercise): string =>
  withLoadUnit(entry.exercise.settings?.loadUnit, () => shortSetInUnit(set, entry));

function shortSetInUnit(set: WorkoutSet, entry: WorkoutExercise): string {
  const mode = sectionMode(entry.section);
  if (mode !== 'standard') {
    return set.durationSec !== null
      ? formatDurationInput(set.durationSec)
      : formatWorkoutSet(set, entry.exercise.trackingType, mode);
  }
  if (set.reps !== null) {
    return set.weightKg ? `${formatDecimalInput(toLoad(set.weightKg))}×${set.reps}` : `${set.reps}`;
  }
  if (set.durationSec !== null && set.distanceM === null) return formatDurationInput(set.durationSec);
  return formatWorkoutSet(set, entry.exercise.trackingType);
}

export const lastTimeLine = (previous: readonly WorkoutSet[], entry: WorkoutExercise): string =>
  withLoadUnit(entry.exercise.settings?.loadUnit, () =>
    previous.map((set) => formatWorkoutSet(set, entry.exercise.trackingType, sectionMode(entry.section))).join('  ·  '),
  );

// Mel, 2026-12-03: the total aimed at and the EMOM, in this session.
export function planTag(entry: WorkoutExercise, plan: EntryPlan | undefined): string {
  const done = entry.sets.reduce((sum, set) => sum + (set.completedAt !== null ? (set.reps ?? 0) : 0), 0);
  const aim = plan?.totalReps ?? null;
  return [
    aim !== null ? L().sport.exerciseRow.repsLeft(Math.max(0, aim - done), aim) : null,
    plan?.emomSec ? `EMOM ${formatDurationInput(plan.emomSec)}` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(' · ');
}

// An exercise on one line of the plan: "3 × 0:45", "4 × 8 · 35 kg", else its
// number of sets.
export const entrySummary = (entry: WorkoutExercise): string =>
  withLoadUnit(entry.exercise.settings?.loadUnit, () => entrySummaryInUnit(entry));

function entrySummaryInUnit(entry: WorkoutExercise): string {
  const [first] = entry.sets;
  const count = entry.sets.length;
  const same = (read: (set: WorkoutSet) => number | null) => entry.sets.every((set) => read(set) === read(first!));
  // Story 30.2: no load or reps in a warm-up or stretches, no reps in skill work.
  if (sectionMode(entry.section) !== 'standard') {
    return first && first.durationSec !== null && same((set) => set.durationSec)
      ? `${count} × ${formatDurationInput(first.durationSec)}`
      : L().sport.workouts.sets(count);
  }
  if (first && first.reps !== null && same((set) => set.reps) && same((set) => set.weightKg)) {
    const load = first.weightKg ? ` · ${formatDecimalInput(toLoad(first.weightKg))} ${weightUnit()}` : '';
    return `${count} × ${first.reps}${load}`;
  }
  if (first && first.reps === null && first.durationSec !== null && same((set) => set.durationSec)) {
    return `${count} × ${formatDurationInput(first.durationSec)}`;
  }
  return L().sport.workouts.sets(count);
}
