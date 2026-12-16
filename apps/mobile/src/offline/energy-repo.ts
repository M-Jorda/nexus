import { Q } from '@nozbe/watermelondb';
import {
  buildEnergyEstimate,
  energyWindow,
  sessionNetKcal,
  type DailyActivityRow,
  type EnergyEstimateResponse,
  type RoutePoint,
  type WatchSession,
} from '@nexus/types';
import { database } from './database';
import { readProfile } from './profile-store';
import { todayDateKey } from '../lib/format';
import type { MealEntryModel } from './models/MealEntryModel';
import type { WeightLogModel } from './models/WeightLogModel';
import type { DailyActivityModel } from './models/DailyActivityModel';
import type { WorkoutLogModel } from './models/WorkoutLogModel';
import type { WorkoutExerciseModel } from './models/WorkoutExerciseModel';
import type { WorkoutSetModel } from './models/WorkoutSetModel';
import type { ExerciseModel } from './models/ExerciseModel';
import type { WatchSessionModel } from './models/WatchSessionModel';

// Story 27.1: the energy estimate computed on the phone from its own tables,
// with the API's very function (@nexus/types energy-estimate.ts).

const alive = Q.where('deleted', Q.notEq(true));

function toActivityRow(row: DailyActivityModel): DailyActivityRow {
  return {
    date: row.date,
    steps: row.steps,
    activeKcal: row.activeKcal,
    totalKcal: row.totalKcal,
    restingHeartRate: row.restingHeartRate,
    sleepMinutes: row.sleepMinutes,
    distanceM: row.distanceM ?? null,
    elevationM: row.elevationM ?? null,
    deepSleepMinutes: row.deepSleepMinutes ?? null,
    remSleepMinutes: row.remSleepMinutes ?? null,
    lightSleepMinutes: row.lightSleepMinutes ?? null,
    awakeMinutes: row.awakeMinutes ?? null,
    spo2Avg: row.spo2Avg ?? null,
    spo2Min: row.spo2Min ?? null,
    updatedAt: (row.updatedAt?.getTime() ? row.updatedAt : row.createdAt).toISOString(),
  };
}

// Mel, 2026-09-30 — the watch's own workouts (walks, runs…).
export function toWatchSession(row: WatchSessionModel): WatchSession {
  let route: RoutePoint[] | null = null;
  try {
    route = row.routeJson ? (JSON.parse(row.routeJson) as RoutePoint[]) : null;
  } catch {
    route = null;
  }
  return {
    id: row.id,
    date: row.date,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    kind: row.kind,
    exerciseType: row.exerciseType,
    title: row.title,
    source: row.source,
    avgHeartRate: row.avgHeartRate,
    maxHeartRate: row.maxHeartRate,
    distanceM: row.distanceM,
    elevationM: row.elevationM,
    activeKcal: row.activeKcal,
    steps: row.steps,
    linkedWorkoutId: row.linkedWorkoutId,
    route,
    updatedAt: (row.updatedAt?.getTime() ? row.updatedAt : row.createdAt).toISOString(),
  };
}

// The outings, newest first: the watch's workouts not covering a NEXUS
// session (those are that session).
export async function listOutings(): Promise<WatchSession[]> {
  const rows = await database
    .get<WatchSessionModel>('watch_sessions')
    .query(alive, Q.where('linked_workout_id', null), Q.sortBy('start_at', Q.desc))
    .fetch();
  return rows.map(toWatchSession);
}

export async function getOuting(id: string): Promise<WatchSession | null> {
  const row = await database
    .get<WatchSessionModel>('watch_sessions')
    .find(id)
    .catch(() => null);
  return row ? toWatchSession(row) : null;
}

// A route read from Health Connect (after Mel allowed it): kept here, sent
// to the PC at the next watch push.
export async function saveOutingRoute(id: string, route: RoutePoint[]): Promise<void> {
  await database.write(async () => {
    const row = await database.get<WatchSessionModel>('watch_sessions').find(id);
    await row.update((r) => {
      r.routeJson = JSON.stringify(route);
      r.routePushed = false;
      r.updatedAt = new Date();
    });
  });
}

// The watch's days in [from, to] (the Accueil steps graph).
export async function activityBetween(from: string, to: string): Promise<DailyActivityRow[]> {
  const rows = await database
    .get<DailyActivityModel>('daily_activities')
    .query(Q.where('date', Q.gte(from)), Q.where('date', Q.lte(to)))
    .fetch();
  return rows.map(toActivityRow).sort((a, b) => a.date.localeCompare(b.date));
}

export async function localEnergyEstimate(to: string = todayDateKey(), days = 60): Promise<EnergyEstimateResponse> {
  const profile = await readProfile();
  const allWeighIns = await database.get<WeightLogModel>('weight_logs').query(alive).fetch();
  const { from, rangeStart } = energyWindow(
    to,
    days,
    allWeighIns.map((log) => log.logDate),
  );
  const inRange = [Q.where('date', Q.gte(from)), Q.where('date', Q.lte(to))];
  const [meals, activity, logs, sessions] = await Promise.all([
    database
      .get<MealEntryModel>('meal_entries')
      .query(...inRange, alive)
      .fetch(),
    database
      .get<DailyActivityModel>('daily_activities')
      .query(...inRange)
      .fetch(),
    database
      .get<WorkoutLogModel>('workout_logs')
      .query(...inRange, alive)
      .fetch(),
    database
      .get<WatchSessionModel>('watch_sessions')
      .query(...inRange, alive)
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
  const exerciseById = new Map(exercises.map((exercise) => [exercise.id, exercise]));

  return buildEnergyEstimate({
    profile: profile?.personalInfo
      ? {
          heightCm: profile.personalInfo.heightCm,
          dateOfBirth: profile.personalInfo.dateOfBirth,
          sex: profile.personalInfo.sex,
          bmrKcal: profile.personalInfo.bmrKcal ?? null,
          intakeOverrides: profile.personalInfo.intakeOverrides ?? null,
        }
      : null,
    from,
    to,
    rangeStart,
    today: todayDateKey(),
    meals: meals.map((meal) => ({ date: meal.date, calories: meal.calories })),
    weighIns: allWeighIns
      .filter((log) => log.logDate >= from && log.logDate <= to)
      .sort((a, b) => a.logDate.localeCompare(b.logDate) || a.createdAt.getTime() - b.createdAt.getTime())
      .map((log) => ({ date: log.logDate, weightKg: log.weightKg })),
    activity: activity.map((row) => {
      const { updatedAt: _updatedAt, ...day } = toActivityRow(row);
      return day;
    }),
    watchSessions: sessions.map((session) => ({
      date: session.date,
      kind: session.kind,
      startAt: session.startAt.toISOString(),
      endAt: session.endAt.toISOString(),
      distanceM: session.distanceM,
      avgHeartRate: session.avgHeartRate,
      maxHeartRate: session.maxHeartRate,
      linkedWorkoutId: session.linkedWorkoutId,
      steps: session.steps,
    })),
    workouts: logs.map((log) => ({
      date: log.date,
      startedAt: log.startedAt ? log.startedAt.toISOString() : null,
      endedAt: log.endedAt ? log.endedAt.toISOString() : null,
      avgHeartRate: log.avgHeartRate ?? null,
      maxHeartRate: log.maxHeartRate ?? null,
      exercises: entries
        .filter((entry) => entry.workoutLogId === log.id)
        .map((entry) => {
          const exercise = exerciseById.get(entry.exerciseId);
          return {
            name: exercise?.name ?? '',
            trackingType: exercise?.trackingType ?? 'WEIGHT_REPS',
            sets: sets
              .filter((set) => set.workoutExerciseId === entry.id)
              .map((set) => ({
                completed: set.completedAt !== null,
                distanceM: set.distanceM,
                durationSec: set.durationSec,
              })),
          };
        }),
    })),
  });
}

// Mel, 2026-12-08 — a past session's approximate calories (@nexus/types).
export async function localSessionKcal(workoutId: string): Promise<number | null> {
  const log = await database
    .get<WorkoutLogModel>('workout_logs')
    .find(workoutId)
    .catch(() => null);
  if (!log) return null;
  const entries = await database
    .get<WorkoutExerciseModel>('workout_exercises')
    .query(Q.where('workout_log_id', log.id), alive)
    .fetch();
  const [profile, weighIns, activity, sets, exercises] = await Promise.all([
    readProfile(),
    database.get<WeightLogModel>('weight_logs').query(alive).fetch(),
    database.get<DailyActivityModel>('daily_activities').query().fetch(),
    database
      .get<WorkoutSetModel>('workout_sets')
      .query(Q.where('workout_exercise_id', Q.oneOf(entries.map((entry) => entry.id))), alive)
      .fetch(),
    database
      .get<ExerciseModel>('exercises')
      .query(Q.where('id', Q.oneOf(entries.map((entry) => entry.exerciseId))))
      .fetch(),
  ]);
  const exerciseById = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  return sessionNetKcal(
    {
      date: log.date,
      startedAt: log.startedAt ? log.startedAt.toISOString() : null,
      endedAt: log.endedAt ? log.endedAt.toISOString() : null,
      avgHeartRate: log.avgHeartRate ?? null,
      maxHeartRate: log.maxHeartRate ?? null,
      exercises: entries.map((entry) => ({
        name: exerciseById.get(entry.exerciseId)?.name ?? '',
        trackingType: exerciseById.get(entry.exerciseId)?.trackingType ?? 'WEIGHT_REPS',
        sets: sets
          .filter((set) => set.workoutExerciseId === entry.id)
          .map((set) => ({
            completed: set.completedAt !== null,
            distanceM: set.distanceM,
            durationSec: set.durationSec,
          })),
      })),
    },
    {
      weighIns: weighIns
        .sort((a, b) => a.logDate.localeCompare(b.logDate) || a.createdAt.getTime() - b.createdAt.getTime())
        .map((row) => ({ date: row.logDate, weightKg: row.weightKg })),
      activity: activity.map(toActivityRow),
      dateOfBirth: profile?.personalInfo?.dateOfBirth ?? null,
    },
  );
}
