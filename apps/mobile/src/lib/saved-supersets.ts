import type { SavedSuperset, WorkoutExercise } from '@nexus/types';

export const SAVED_SUPERSETS_MAX = 50;
const NAME_MAX = 80;

// The name offered when saving: its exercises, « Tractions + Dips ».
export function defaultSupersetName(entries: WorkoutExercise[]): string {
  return entries
    .map((entry) => entry.exercise.name)
    .join(' + ')
    .slice(0, NAME_MAX);
}

// Mel, 2026-11-04 — a session's superset as a saved one: its exercises in
// order, each one's rest inside it, and its sets (done or planned) as targets.
export function toSavedSuperset(entries: WorkoutExercise[], name: string, id: string): SavedSuperset {
  return {
    id,
    name: name.trim().slice(0, NAME_MAX),
    exercises: entries.map((entry) => ({
      exerciseId: entry.exercise.id,
      restSeconds: entry.restSeconds ?? null,
      sets: entry.sets
        .filter((set) => [set.reps, set.weightKg, set.durationSec, set.distanceM].some((value) => value !== null))
        .slice(0, 20)
        .map((set) => ({
          reps: set.reps,
          weightKg: set.weightKg,
          durationSec: set.durationSec,
          distanceM: set.distanceM,
          elevationM: set.elevationM,
          variant: set.variant ?? null,
        })),
    })),
  };
}

// Saving under a name already used replaces that one (the superset updated).
export function withSaved(list: SavedSuperset[], saved: SavedSuperset): SavedSuperset[] {
  const key = saved.name.toLocaleLowerCase();
  const others = list.filter((item) => item.name.toLocaleLowerCase() !== key && item.id !== saved.id);
  return [...others, saved].slice(-SAVED_SUPERSETS_MAX);
}
