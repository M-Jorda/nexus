import { markTrainingHydrated } from './xp-repo';
import type { Model } from '@nozbe/watermelondb';
import type { Exercise, WorkoutLog } from '@nexus/types';
import { database } from './database';
import { toNameKey } from './name-key';
import { canReachPc } from './can-reach-pc';
import type { ExerciseModel } from './models/ExerciseModel';
import type { WorkoutExerciseModel } from './models/WorkoutExerciseModel';
import type { WorkoutLogModel } from './models/WorkoutLogModel';
import type { WorkoutSetModel } from './models/WorkoutSetModel';
import type { TrainingSyncRecord, TrainingTable } from './training-sync-plan';
import * as trainingApi from '../api/training.api';

// Story 12.3 AC6 — the pull half of training sync. The phone keeps a local
// mirror of the catalog and the session history (previous performance must
// be readable at the gym, offline). Rules:
// - runs after the push (sync-executor.ts::runSync), so local edits reach
//   the server before its state is copied back;
// - never overwrites a row that is still pending_sync (unsent local edits
//   win until they're pushed);
// - removes local rows that were synced but no longer exist server-side
//   (deleted, or re-created with new ids by the web editor's full-tree save).
// All writes land in one batch: a failed pull leaves the mirror untouched.
// The pending checks and every prepare* call happen *inside* the writer on
// rows re-read there: a user edit (set checked off mid-pull) either lands
// before — and is then seen as pending and skipped — or after this batch;
// it can never be overwritten by, or collide with, a stale snapshot.

type Builder<T> = (record: T) => void;

function ms(iso: string): number {
  return Date.parse(iso);
}

function dateOrNull(iso: string | null): Date | null {
  return iso ? new Date(iso) : null;
}

async function loadAll<T extends TrainingSyncRecord>(table: TrainingTable): Promise<Map<string, T>> {
  const records = await database.get<T>(table).query().fetch();
  return new Map(records.map((record) => [record.id, record]));
}

export async function hydrateTraining(): Promise<void> {
  if (!canReachPc()) {
    return;
  }
  const [exercises, workouts] = await Promise.all([trainingApi.listExercises(), trainingApi.listWorkouts()]);

  await database.write(async () => {
    await applyPull(exercises, workouts);
  });
  // Story 31.1: the journey's scanner may now read the sessions.
  await markTrainingHydrated().catch(() => undefined);
}

async function applyPull(exercises: Exercise[], workouts: WorkoutLog[]): Promise<void> {
  const [localExercises, localLogs, localEntries, localSets] = await Promise.all([
    loadAll<ExerciseModel & TrainingSyncRecord>('exercises'),
    loadAll<WorkoutLogModel & TrainingSyncRecord>('workout_logs'),
    loadAll<WorkoutExerciseModel & TrainingSyncRecord>('workout_exercises'),
    loadAll<WorkoutSetModel & TrainingSyncRecord>('workout_sets'),
  ]);

  const batch: Model[] = [];
  const seen: Record<TrainingTable, Set<string>> = {
    exercises: new Set(),
    workout_logs: new Set(),
    workout_exercises: new Set(),
    workout_sets: new Set(),
  };

  function upsert<T extends TrainingSyncRecord>(
    table: TrainingTable,
    local: Map<string, T>,
    id: string,
    createdAt: string,
    updatedAt: string,
    apply: Builder<T>,
  ): void {
    seen[table].add(id);
    const existing = local.get(id);
    if (existing?.pendingSync) {
      return;
    }
    const fill = (record: T): void => {
      apply(record);
      record.updatedAt = new Date(ms(updatedAt));
      record.pendingSync = false;
      record.deleted = false;
    };
    if (existing) {
      batch.push(existing.prepareUpdate(fill));
    } else {
      batch.push(
        database.get<T>(table).prepareCreate((record) => {
          record._raw.id = id;
          (record._raw as unknown as Record<string, unknown>).created_at = ms(createdAt);
          record.syncKey = '';
          fill(record);
        }),
      );
    }
  }

  for (const exercise of exercises) {
    upsert('exercises', localExercises, exercise.id, exercise.createdAt, exercise.updatedAt, (r) =>
      fillExercise(r, exercise),
    );
  }

  for (const workout of workouts) {
    upsert('workout_logs', localLogs, workout.id, workout.createdAt, workout.updatedAt, (r) => {
      r.date = workout.date;
      r.name = workout.name;
      r.startedAt = dateOrNull(workout.startedAt);
      r.endedAt = dateOrNull(workout.endedAt);
      r.note = workout.note;
      r.perceivedEffort = workout.perceivedEffort;
      // Absent from a not-yet-updated server: keep the local value.
      if (workout.soreness !== undefined) {
        r.soreness = workout.soreness;
      }
      if (workout.sorenessNote !== undefined) {
        r.sorenessNote = workout.sorenessNote;
      }
      // Story 27.1: the watch's heart rate (the phone's own reading wins
      // until the server has it).
      if (workout.avgHeartRate != null && workout.maxHeartRate != null) {
        r.avgHeartRate = workout.avgHeartRate;
        r.maxHeartRate = workout.maxHeartRate;
      }
      // Absent from a not-yet-updated server: keep the local value.
      if (workout.coachReview !== undefined) {
        r.coachReview = workout.coachReview;
      }
    });
    for (const entry of workout.exercises) {
      // Child rows have no timestamps in the API tree; the log's stand in.
      upsert('workout_exercises', localEntries, entry.id, workout.createdAt, workout.updatedAt, (r) => {
        r.workoutLogId = workout.id;
        r.exerciseId = entry.exercise.id;
        r.position = entry.position;
        r.note = entry.note;
        r.supersetId = entry.supersetId ?? null;
        r.restSeconds = entry.restSeconds ?? null;
        // Absent from a not-yet-updated server: keep the local one.
        if (entry.section !== undefined) r.section = entry.section ?? null;
      });
      for (const set of entry.sets) {
        upsert('workout_sets', localSets, set.id, workout.createdAt, workout.updatedAt, (r) => {
          r.workoutExerciseId = entry.id;
          r.position = set.position;
          r.reps = set.reps;
          r.weightKg = set.weightKg;
          r.durationSec = set.durationSec;
          r.distanceM = set.distanceM;
          r.elevationM = set.elevationM;
          r.rpe = set.rpe;
          // Absent from a not-yet-updated server: keep the local one.
          if (set.variant !== undefined) r.variant = set.variant ?? null;
          if (set.holdSec !== undefined) r.holdSec = set.holdSec ?? null;
          r.completedAt = dateOrNull(set.completedAt);
        });
      }
    }
  }

  // Synced rows the server no longer has. Pending rows (including
  // tombstones waiting to be pushed) are left alone — if the server deleted
  // them, their push is answered ENTITY_DELETED/PARENT_DELETED and
  // sync-executor.ts drops them. Exercises are never deleted server-side
  // (archive only), so they're never pruned: a local entry may still point
  // at one.
  const locals: Array<[TrainingTable, Map<string, TrainingSyncRecord>]> = [
    ['workout_sets', localSets],
    ['workout_exercises', localEntries],
    ['workout_logs', localLogs],
  ];
  for (const [table, local] of locals) {
    for (const record of local.values()) {
      if (!record.pendingSync && !seen[table].has(record.id)) {
        batch.push(record.prepareDestroyPermanently());
      }
    }
  }

  if (batch.length > 0) {
    await database.batch(...batch);
  }
}

function fillExercise(record: ExerciseModel, exercise: Exercise): void {
  record.name = exercise.name;
  record.nameKey = toNameKey(exercise.name);
  record.trackingType = exercise.trackingType;
  record.restSeconds = exercise.restSeconds;
  record.isSeeded = exercise.isSeeded;
  // Absent from a not-yet-updated server: keep the local values.
  if (exercise.muscles !== undefined) record.muscles = exercise.muscles;
  if (exercise.coach !== undefined) record.coach = exercise.coach;
  if (exercise.coachNotes !== undefined) record.coachNotes = exercise.coachNotes;
  if (exercise.settings !== undefined) record.settings = exercise.settings;
  // The API exposes `archived`, not the date; keep a local date once set.
  record.archivedAt = exercise.archived ? (record.archivedAt ?? new Date(ms(exercise.updatedAt))) : null;
}
