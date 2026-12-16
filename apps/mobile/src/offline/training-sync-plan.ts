import { Q, type Model } from '@nozbe/watermelondb';
import type { SyncResult } from '@nexus/types';
import type { SyncOperation } from '@nexus/types';
import { database } from './database';
import type { ExerciseModel } from './models/ExerciseModel';
import type { WorkoutExerciseModel } from './models/WorkoutExerciseModel';
import type { WorkoutLogModel } from './models/WorkoutLogModel';
import type { WorkoutSetModel } from './models/WorkoutSetModel';

// Story 12.3 — why training rows don't follow the other tables' sync contract
// (create-only, idempotencyKey = record.id): a session is edited
// continuously (sets checked off, corrected, removed), often after a first
// partial sync. Reusing the record id as the key would make the server's
// ledger answer every later edit with the first outcome — the edit silently
// never lands (same bug class as the Epic 10 habit re-toggle fix in
// useHabits.ts). So each row carries `sync_key`, a fresh random UUID on every
// local change, sent as the idempotency key — random, not a counter, so a
// reinstall or a second device can never reuse a key the server's ledger
// already answered. Deletions are tombstones sent as real `delete`
// operations, then destroyed locally once acknowledged.
//
// Server answers ENTITY_DELETED / PARENT_DELETED are final: the row (or its
// parent) was deleted server-side, and that explicit delete wins over the
// offline edit — the row and its local descendants are dropped
// (dropDeletedOnServer). Every other failure is retried on the next run.

export type TrainingTable = 'exercises' | 'workout_logs' | 'workout_exercises' | 'workout_sets';

// Parent-first: the server rejects a child whose parent it doesn't have yet
// (PARENT_NOT_FOUND), so upserts go down the tree and deletes go up it.
const TRAINING_TABLES_PARENT_FIRST: TrainingTable[] = [
  'exercises',
  'workout_logs',
  'workout_exercises',
  'workout_sets',
];

const ENTITY_TYPE: Record<TrainingTable, SyncOperation['entityType']> = {
  exercises: 'exercise',
  workout_logs: 'workout_log',
  workout_exercises: 'workout_exercise',
  workout_sets: 'workout_set',
};

export interface TrainingSyncRecord extends Model {
  pendingSync: boolean;
  syncKey: string;
  deleted: boolean;
  updatedAt: Date;
}

export interface PlannedTrainingOperation {
  operation: SyncOperation;
  record: TrainingSyncRecord;
  // The key this operation carries: an edit made while the request is in
  // flight gives the record a new key, and that newer state must stay pending.
  key: string;
  table: TrainingTable;
  isDelete: boolean;
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function payloadFor(table: TrainingTable, record: Model): Record<string, unknown> {
  switch (table) {
    case 'exercises': {
      const exercise = record as ExerciseModel;
      return {
        name: exercise.name,
        trackingType: exercise.trackingType,
        restSeconds: exercise.restSeconds,
        archived: exercise.archivedAt !== null,
        muscles: exercise.muscles ?? null,
        coach: exercise.coach ?? null,
        coachNotes: exercise.coachNotes ?? null,
        settings: exercise.settings ?? null,
      };
    }
    case 'workout_logs': {
      const log = record as WorkoutLogModel;
      return {
        date: log.date,
        name: log.name,
        startedAt: iso(log.startedAt),
        endedAt: iso(log.endedAt),
        note: log.note,
        perceivedEffort: log.perceivedEffort,
        soreness: log.soreness ?? null,
        sorenessNote: log.sorenessNote ?? null,
        coachReview: log.coachReview ?? null,
      };
    }
    case 'workout_exercises': {
      const entry = record as WorkoutExerciseModel;
      return {
        workoutLogId: entry.workoutLogId,
        exerciseId: entry.exerciseId,
        position: entry.position,
        note: entry.note,
        supersetId: entry.supersetId ?? null,
        restSeconds: entry.restSeconds ?? null,
        section: entry.section ?? null,
      };
    }
    case 'workout_sets': {
      const set = record as WorkoutSetModel;
      return {
        workoutExerciseId: set.workoutExerciseId,
        position: set.position,
        reps: set.reps,
        weightKg: set.weightKg,
        durationSec: set.durationSec,
        distanceM: set.distanceM,
        elevationM: set.elevationM,
        rpe: set.rpe,
        variant: set.variant ?? null,
        holdSec: set.holdSec ?? null,
        completedAt: iso(set.completedAt),
      };
    }
  }
}

// Pure: turns pending rows (grouped by table) into ordered operations.
export function planTrainingOperations(
  pendingByTable: ReadonlyMap<TrainingTable, TrainingSyncRecord[]>,
): PlannedTrainingOperation[] {
  const plan = (table: TrainingTable, record: TrainingSyncRecord): PlannedTrainingOperation => ({
    operation: {
      idempotencyKey: record.syncKey,
      operationType: record.deleted ? 'delete' : 'create',
      entityType: ENTITY_TYPE[table],
      entityId: record.id,
      payload: record.deleted ? {} : payloadFor(table, record),
      clientTimestamp: record.updatedAt.toISOString(),
    },
    record,
    key: record.syncKey,
    table,
    isDelete: record.deleted,
  });

  const upserts: PlannedTrainingOperation[] = [];
  const deletes: PlannedTrainingOperation[] = [];
  for (const table of TRAINING_TABLES_PARENT_FIRST) {
    for (const record of pendingByTable.get(table) ?? []) {
      (record.deleted ? deletes : upserts).push(plan(table, record));
    }
  }
  // Children first on the way up: a set's delete must not follow its entry's
  // (the server cascade would already have removed it — harmless, but the
  // explicit order keeps each op meaningful on its own).
  deletes.reverse();
  return [...upserts, ...deletes];
}

export async function pendingTrainingRecords(): Promise<Map<TrainingTable, TrainingSyncRecord[]>> {
  const result = new Map<TrainingTable, TrainingSyncRecord[]>();
  for (const table of TRAINING_TABLES_PARENT_FIRST) {
    const records = await database.get<TrainingSyncRecord>(table).query(Q.where('pending_sync', true)).fetch();
    result.set(table, records);
  }
  return result;
}

// Must run inside database.write (see sync-executor.ts::runSync).
export async function applyTrainingSuccess(planned: PlannedTrainingOperation): Promise<void> {
  const { record } = planned;
  // Destroyed locally while the request was in flight (removeExercise /
  // deleteWorkout drop pending children): nothing left to mark.
  if (isDestroyed(record)) {
    return;
  }
  if (planned.isDelete) {
    await record.destroyPermanently();
    return;
  }
  // Edited again while this request was in flight: that newer state is
  // still unsent — keep it pending for the next run.
  if (record.syncKey !== planned.key) {
    return;
  }
  await record.update((r) => {
    (r as TrainingSyncRecord).pendingSync = false;
  });
}

function isDestroyed(record: Model): boolean {
  return (record._raw as { _status?: string })._status === 'deleted' || record._preparedState === 'destroyPermanently';
}

const FINAL_ERRORS: ReadonlySet<string> = new Set(['ENTITY_DELETED', 'PARENT_DELETED']);

export function isFinalTrainingFailure(result: SyncResult): boolean {
  return !result.success && result.error !== undefined && FINAL_ERRORS.has(result.error);
}

// Must run inside database.write. Drops a row the server deleted (or whose
// parent it deleted) together with its local descendants, which can't sync
// either once their parent is gone.
export async function dropDeletedOnServer(planned: PlannedTrainingOperation): Promise<void> {
  const { record, table } = planned;
  if (isDestroyed(record)) {
    return;
  }
  const doomed: Model[] = [record];
  if (table === 'workout_logs') {
    const entries = await database.get<Model>('workout_exercises').query(Q.where('workout_log_id', record.id)).fetch();
    doomed.push(...entries);
    doomed.push(
      ...(await database
        .get<Model>('workout_sets')
        .query(Q.where('workout_exercise_id', Q.oneOf(entries.map((entry) => entry.id))))
        .fetch()),
    );
  } else if (table === 'workout_exercises') {
    doomed.push(
      ...(await database.get<Model>('workout_sets').query(Q.where('workout_exercise_id', record.id)).fetch()),
    );
  }
  await database.batch(...doomed.filter((r) => !isDestroyed(r)).map((r) => r.prepareDestroyPermanently()));
}
