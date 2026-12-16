import { excludedFromProgress, type WorkoutLog, type WorkoutSet } from '@nexus/types';
import { estimatedOneRepMax } from './progression';
import { MUSCLE_LABELS } from './muscles';

// Mel, 2026-10-23 — « je pense que je charge un peu trop un exercice et fais
// mal les répétitions »: the coach compares a load with Mel's other exercises.
// Each loaded exercise's best normal set of the last days (by estimated 1RM),
// with its main muscles, one line each.

const MAX_LINES = 30;
const frNumber = (value: number) => String(Math.round(value * 10) / 10).replace('.', ',');

export function loadsOverview(workouts: WorkoutLog[], since: string): string[] {
  const best = new Map<string, { line: string; e1rm: number }>();
  for (const workout of workouts) {
    if (workout.date < since) continue;
    for (const entry of workout.exercises) {
      if (excludedFromProgress(entry.section)) continue;
      const muscles = entry.exercise.muscles?.primary.map((muscle) => MUSCLE_LABELS[muscle]).join(', ');
      for (const set of entry.sets as WorkoutSet[]) {
        if (set.completedAt === null || set.variant || !set.reps || !set.weightKg || set.weightKg <= 0) continue;
        const e1rm = estimatedOneRepMax(set.reps, set.weightKg);
        const current = best.get(entry.exercise.id);
        if (current && current.e1rm >= e1rm) continue;
        best.set(entry.exercise.id, {
          e1rm,
          line: `${entry.exercise.name}${muscles ? ` (${muscles})` : ''} : ${frNumber(set.weightKg)} kg × ${set.reps} (1RM est. ${frNumber(e1rm)} kg)`,
        });
      }
    }
  }
  return [...best.values()]
    .map(({ line }) => line)
    .sort((a, b) => a.localeCompare(b, 'fr'))
    .slice(0, MAX_LINES);
}
