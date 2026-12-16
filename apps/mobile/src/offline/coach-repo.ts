import { Q } from '@nozbe/watermelondb';
import {
  HEALTH_WINDOW_DAYS,
  WEIGHT_CONTEXT_DAYS,
  addDays,
  detectTrends,
  type HealthData,
  type Trend,
} from '@nexus/types';
import { effectiveGoals } from '../lib/weight-goals';
import { listEnergyRatings } from './energy-rating-repo';
import { database } from './database';
import { readProfile } from './profile-store';
import { localEnergyEstimate } from './energy-repo';
import { todayDateKey } from '../lib/format';
import type { MealEntryModel } from './models/MealEntryModel';
import type { WeightLogModel } from './models/WeightLogModel';
import type { WorkoutLogModel } from './models/WorkoutLogModel';
import type { WorkoutExerciseModel } from './models/WorkoutExerciseModel';
import type { WorkoutSetModel } from './models/WorkoutSetModel';
import type { ExerciseModel } from './models/ExerciseModel';
import { alertIsOn } from '../features/coach-alerts';
import type { DailyActivityModel } from './models/DailyActivityModel';

// Story 27.3: the coach's trend rules (@nexus/types coach-trends.ts) on the
// phone's own data, as the API's health-context-service.ts loads it — used
// when the PC can't be reached (notifications/coach-background.ts).

const alive = Q.where('deleted', Q.notEq(true));
const asDate = (key: string) => new Date(`${key}T00:00:00Z`);

export async function localHealthData(today: string = todayDateKey()): Promise<HealthData> {
  const since = addDays(today, -(HEALTH_WINDOW_DAYS - 1));
  const weighSince = addDays(today, -(HEALTH_WINDOW_DAYS * 2 - 1));
  const [profile, meals, weighIns, logs, activity] = await Promise.all([
    readProfile(),
    database
      .get<MealEntryModel>('meal_entries')
      .query(Q.where('date', Q.gte(since)), alive)
      .fetch(),
    database
      .get<WeightLogModel>('weight_logs')
      .query(Q.where('date', Q.gte(weighSince)), alive)
      .fetch(),
    database
      .get<WorkoutLogModel>('workout_logs')
      .query(Q.where('date', Q.gte(since)), alive)
      .fetch(),
    database
      .get<DailyActivityModel>('daily_activities')
      .query(Q.where('date', Q.gte(since)))
      .fetch(),
  ]);
  const entries = logs.length
    ? await database
        .get<WorkoutExerciseModel>('workout_exercises')
        .query(Q.where('workout_log_id', Q.oneOf(logs.map((log) => log.id))), alive)
        .fetch()
    : [];
  const [sets, exercises] = entries.length
    ? await Promise.all([
        database
          .get<WorkoutSetModel>('workout_sets')
          .query(Q.where('workout_exercise_id', Q.oneOf(entries.map((entry) => entry.id))), alive)
          .fetch(),
        database
          .get<ExerciseModel>('exercises')
          .query(Q.where('id', Q.oneOf([...new Set(entries.map((entry) => entry.exerciseId))])))
          .fetch(),
      ])
    : [[], []];
  const names = new Map(exercises.map((exercise) => [exercise.id, exercise.name]));
  return {
    targets: profile?.nutritionTargets ?? null,
    targetsHistory: profile?.personalInfo?.targetsHistory ?? [],
    meals: meals.map((meal) => ({
      date: asDate(meal.date),
      calories: meal.calories,
      protein: meal.protein,
      carbs: meal.carbs,
      fat: meal.fat,
    })),
    weighIns: weighIns
      // Same day: the last one entered counts (Mel, 2026-10-04).
      .sort((a, b) => a.logDate.localeCompare(b.logDate) || a.createdAt.getTime() - b.createdAt.getTime())
      .map((log) => ({ date: asDate(log.logDate), weightKg: log.weightKg })),
    workouts: logs
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((log) => ({
        date: asDate(log.date),
        name: log.name,
        perceivedEffort: log.perceivedEffort,
        exercises: entries
          .filter((entry) => entry.workoutLogId === log.id)
          .sort((a, b) => a.position - b.position)
          .map((entry) => ({
            name: names.get(entry.exerciseId) ?? '',
            completedSets: sets.filter((set) => set.workoutExerciseId === entry.id && set.completedAt !== null).length,
          })),
      })),
    activity: activity
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((row) => ({
        date: asDate(row.date),
        steps: row.steps,
        sleepMinutes: row.sleepMinutes,
        // Mel, 2026-09-30 — the night's deep sleep and blood oxygen.
        deepSleepMinutes: row.deepSleepMinutes ?? null,
        spo2Avg: row.spo2Avg ?? null,
        spo2Min: row.spo2Min ?? null,
        activeKcal: row.activeKcal,
      })),
  };
}

// Today's trends, with each day's activity from the local energy estimate
// (as coach-service.ts::runTrendCheck).
// Mel, 2026-10-04: and what the weight coach reads — 12 weeks of the
// estimate, the dated milestones, the evening energy ratings.
export async function localTrends(today: string = todayDateKey()): Promise<Trend[]> {
  const [data, estimate, profile, ratings] = await Promise.all([
    localHealthData(today),
    localEnergyEstimate(today, WEIGHT_CONTEXT_DAYS),
    readProfile(),
    listEnergyRatings().catch(() => []),
  ]);
  // Mel, 2026-11-04: only those of the features that are on.
  return detectTrends(data, today, new Map(estimate.days.map((day) => [day.date, day.activityKcal])), {
    energy: estimate.days,
    goals: effectiveGoals(profile?.personalInfo),
    ratings,
  }).filter((trend) => alertIsOn(trend.kind));
}
