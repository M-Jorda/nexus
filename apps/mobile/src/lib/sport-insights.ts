import {
  excludedFromProgress,
  recordOf,
  stagnationOf,
  type DailyActivityRow,
  type Exercise,
  type ProgressMark,
  type WorkoutLog,
} from '@nexus/types';
import { isInProgress } from './training-format';
import { METRIC_LABELS, buildProgress, formatMetricValue, metricFor } from './progression';
import { addDaysKey } from './week';
import { L } from '../i18n';

// Mel, 2026-10-21 — Sport's Progression and Récupération tabs: what the
// sessions and the watch already know, read per exercise and per night.
// Pure: the tabs only show it.

const done = (workout: WorkoutLog) =>
  !isInProgress(workout) && workout.exercises.some((entry) => entry.sets.some((set) => set.completedAt !== null));

export interface ExerciseHistory {
  exercise: Exercise;
  // One per session (its best set), oldest first.
  marks: ProgressMark[];
}

// Every exercise's sessions, from the finished workouts.
export function exerciseHistories(workouts: WorkoutLog[]): Map<string, ExerciseHistory> {
  const oldestFirst = workouts
    .filter(done)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const sessions = new Map<string, { exercise: Exercise; rows: Parameters<typeof buildProgress>[1] }>();
  for (const workout of oldestFirst) {
    for (const entry of workout.exercises) {
      const sets = entry.sets.filter((set) => set.completedAt !== null);
      if (sets.length === 0 || excludedFromProgress(entry.section)) continue;
      const current = sessions.get(entry.exercise.id) ?? { exercise: entry.exercise, rows: [] };
      current.rows.push({ workoutId: workout.id, date: workout.date, createdAt: workout.createdAt, sets });
      sessions.set(entry.exercise.id, current);
    }
  }
  return new Map(
    [...sessions].map(([id, { exercise, rows }]) => [
      id,
      {
        exercise,
        marks: buildProgress(exercise.trackingType, rows).map(({ workoutId, date, value }) => ({
          workoutId,
          date,
          value,
        })),
      },
    ]),
  );
}

const lowerIsBetter = (exercise: Pick<Exercise, 'trackingType'>) => exercise.trackingType === 'DISTANCE';

export type ExerciseTrend = 'up' | 'down' | 'flat' | 'stall';

export interface ExerciseSummary {
  exercise: Exercise;
  lastDate: string;
  // « 1RM estimé 42 kg », « Max reps 14 ».
  last: string;
  trend: ExerciseTrend | null;
  // The long stall in words (the coach's rule), when there is one.
  stall: string | null;
}

// An exercise over the last 4 weeks: better, worse or level than its first
// session of the period; a long stall (STALL_SESSIONS over STALL_DAYS) first.
export function exerciseTrend({ exercise, marks }: ExerciseHistory, today: string): ExerciseTrend | null {
  if (stagnationOf(marks, lowerIsBetter(exercise))) return 'stall';
  const recent = marks.filter((mark) => mark.date >= addDaysKey(today, -27));
  if (recent.length < 2) return null;
  const [start, end] = [recent[0]!.value, recent[recent.length - 1]!.value];
  if (end === start) return 'flat';
  return end > start !== lowerIsBetter(exercise) ? 'up' : 'down';
}

// The exercises done these 8 weeks, the most recent first.
export function exerciseSummaries(histories: Map<string, ExerciseHistory>, today: string): ExerciseSummary[] {
  const since = addDaysKey(today, -55);
  return [...histories.values()]
    .filter(({ marks }) => marks.length > 0 && marks[marks.length - 1]!.date >= since)
    .map((history) => {
      const { exercise, marks } = history;
      const metric = metricFor(exercise.trackingType);
      const lastMark = marks[marks.length - 1]!;
      const stall = stagnationOf(marks, lowerIsBetter(exercise));
      return {
        exercise,
        lastDate: lastMark.date,
        last: `${METRIC_LABELS[metric]} ${formatMetricValue(metric, lastMark.value)}`,
        trend: exerciseTrend(history, today),
        stall: stall ? L().sport.bits.stall(formatMetricValue(metric, stall.best), stall.since, stall.sessions) : null,
      };
    })
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.exercise.name.localeCompare(b.exercise.name, 'fr'));
}

export interface RecentRecord {
  exerciseId: string;
  name: string;
  date: string;
  text: string;
}

// Each exercise's latest record of the last 30 days, the newest first.
export function recentRecords(histories: Map<string, ExerciseHistory>, today: string): RecentRecord[] {
  const since = addDaysKey(today, -29);
  const records: RecentRecord[] = [];
  for (const { exercise, marks } of histories.values()) {
    const metric = metricFor(exercise.trackingType);
    for (let index = marks.length - 1; index > 0 && marks[index]!.date >= since; index -= 1) {
      const mark = marks[index]!;
      const record = recordOf(marks, mark.workoutId, lowerIsBetter(exercise));
      if (!record) continue;
      records.push({
        exerciseId: exercise.id,
        name: exercise.name,
        date: mark.date,
        text: L().sport.insights.record(
          `${METRIC_LABELS[metric]} ${formatMetricValue(metric, record.value)}`,
          '',
          formatMetricValue(metric, record.previous),
        ),
      });
      break;
    }
  }
  return records.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'fr'));
}

// ── Récupération ──

// Resting heart rate this many beats over its 4-week mean, 3 days running:
// the body is tired (or getting ill) — the usual sign to train lighter.
export const RESTING_HR_RISE = 5;

export interface RecoveryNights {
  // The last 7 nights, oldest first (minutes, null without a reading).
  nights: Array<{ date: string; minutes: number | null }>;
  averageMinutes: number | null;
}

export function recoveryNights(days: DailyActivityRow[], today: string): RecoveryNights {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const nights = Array.from({ length: 7 }, (_, index) => {
    const date = addDaysKey(today, index - 6);
    return { date, minutes: byDate.get(date)?.sleepMinutes ?? null };
  });
  const known = nights.map((night) => night.minutes).filter((minutes): minutes is number => minutes !== null);
  return {
    nights,
    averageMinutes: known.length > 0 ? Math.round(known.reduce((sum, value) => sum + value, 0) / known.length) : null,
  };
}

export interface RestingHeart {
  latest: number | null;
  // Mean of the 28 days before the last 3.
  usual: number | null;
  // The last 3 days all RESTING_HR_RISE over the usual.
  raised: boolean;
}

export function restingHeart(days: DailyActivityRow[], today: string): RestingHeart {
  const readings = days
    .filter((day) => day.restingHeartRate !== null && day.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const recentFrom = addDaysKey(today, -2);
  const recent = readings.filter((day) => day.date >= recentFrom).map((day) => day.restingHeartRate!);
  const before = readings
    .filter((day) => day.date < recentFrom && day.date >= addDaysKey(recentFrom, -28))
    .map((day) => day.restingHeartRate!);
  const usual = before.length >= 7 ? Math.round(before.reduce((sum, value) => sum + value, 0) / before.length) : null;
  return {
    latest: readings.length > 0 ? readings[readings.length - 1]!.restingHeartRate : null,
    usual,
    raised: usual !== null && recent.length === 3 && recent.every((value) => value >= usual + RESTING_HR_RISE),
  };
}

// The finished sessions of the last 14 days that noted soreness, newest first.
export function recentSoreness(
  workouts: WorkoutLog[],
  today: string,
): Array<{ id: string; date: string; name: string; level: number; note: string | null }> {
  const since = addDaysKey(today, -13);
  return workouts
    .filter((workout) => done(workout) && workout.date >= since && workout.date <= today && workout.soreness !== null)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((workout) => ({
      id: workout.id,
      date: workout.date,
      name: workout.name,
      level: workout.soreness!,
      note: workout.sorenessNote,
    }));
}

// The week's mean intake − expenditure over its fully logged past days
// (today, still being logged, aside); null under 3 such days.
export function weekBalance(
  days: ReadonlyArray<{
    date: string;
    intakeKcal: number | null;
    tdeeKcal: number;
    partial: boolean;
    incomplete: boolean;
  }>,
  today: string,
): number | null {
  const weekFrom = addDaysKey(today, -7);
  const logged = days.filter(
    (day) => day.date >= weekFrom && day.date < today && day.intakeKcal !== null && !day.partial && !day.incomplete,
  );
  if (logged.length < 3) return null;
  return logged.reduce((sum, day) => sum + (day.intakeKcal! - day.tdeeKcal), 0) / logged.length;
}
