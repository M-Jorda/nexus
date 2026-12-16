import {
  excludedFromProgress,
  personalWeekSets,
  type MuscleId,
  type MuscleTrend,
  type WeekSetsContext,
  type WeekSetsTarget,
  type WorkoutLog,
} from '@nexus/types';
import { muscleVolume } from '../training/coach-ai';
import { isInProgress } from './training-format';
import { exerciseHistories, exerciseTrend } from './sport-insights';
import { addDaysKey } from './week';

// Mel, 2026-10-21 — the sets of the last 7 days per muscle (MuscleWeekCard),
// each against Mel's own target (@nexus/types personalWeekSets): the week's
// calorie balance and soreness, and how the muscle's main exercises went
// these 4 weeks.

const done = (workout: WorkoutLog) =>
  !isInProgress(workout) && workout.exercises.some((entry) => entry.sets.some((set) => set.completedAt !== null));

export interface MuscleWeekRow {
  muscle: MuscleId;
  sets: number;
  trend: MuscleTrend;
  target: WeekSetsTarget;
}

export function muscleWeekRows(workouts: WorkoutLog[], today: string, balanceKcal: number | null): MuscleWeekRow[] {
  const weekFrom = addDaysKey(today, -6);
  const monthFrom = addDaysKey(today, -27);
  const kept = workouts.filter((workout) => done(workout) && workout.date <= today);
  const week = new Map<MuscleId, number>();
  const worked = new Set<MuscleId>();
  const mainExercises = new Map<MuscleId, Set<string>>();
  const soreness: number[] = [];
  for (const workout of kept) {
    if (workout.date < monthFrom) continue;
    if (workout.date >= weekFrom && workout.soreness !== null) soreness.push(workout.soreness);
    for (const [muscle, sets] of muscleVolume(workout)) {
      worked.add(muscle);
      if (workout.date >= weekFrom) week.set(muscle, (week.get(muscle) ?? 0) + sets);
    }
    for (const entry of workout.exercises) {
      if (excludedFromProgress(entry.section)) continue;
      for (const muscle of entry.exercise.muscles?.primary ?? []) {
        if (!mainExercises.has(muscle)) mainExercises.set(muscle, new Set());
        mainExercises.get(muscle)!.add(entry.exercise.id);
      }
    }
  }
  const context: WeekSetsContext = { balanceKcal, soreness };
  const histories = exerciseHistories(kept);
  const trendOf = (exerciseId: string) => {
    const history = histories.get(exerciseId);
    return history ? exerciseTrend(history, today) : null;
  };
  return [...worked].map((muscle) => {
    const read = [...(mainExercises.get(muscle) ?? [])].map(trendOf).filter((value) => value !== null);
    const ups = read.filter((value) => value === 'up').length;
    const exercises = mainExercises.get(muscle)?.size ?? 0;
    const trend: MuscleTrend = read.includes('stall') ? 'stall' : ups > 0 && ups * 2 >= exercises ? 'progress' : null;
    return { muscle, sets: week.get(muscle) ?? 0, trend, target: personalWeekSets(context, trend) };
  });
}
