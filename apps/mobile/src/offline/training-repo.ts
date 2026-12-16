import { Q, type Model } from '@nozbe/watermelondb';
import type {
  Exercise,
  ExerciseCoach,
  ExerciseCoachNote,
  ExerciseMuscles,
  ExerciseSettings,
  ExerciseTrackingType,
  SavedSuperset,
  WorkoutCoachReview,
  WorkoutLog,
  WorkoutSet,
  SavedBlock,
} from '@nexus/types';
import {
  COACH_NOTES_MAX,
  defaultSetsFor,
  duplicateName,
  excludedFromProgress,
  patchExerciseSettings,
  orderBySection,
  sectionIdOf,
  sectionMode,
  storedSection,
  type SectionMode,
} from '@nexus/types';
import { database } from './database';
import { newId } from './id';
import { toNameKey } from './name-key';
import { runSync } from './sync-executor';
import { syncXp } from './xp-repo';
import { ExerciseModel } from './models/ExerciseModel';
import { WorkoutExerciseModel } from './models/WorkoutExerciseModel';
import { WorkoutLogModel } from './models/WorkoutLogModel';
import { WorkoutSetModel } from './models/WorkoutSetModel';
import { localDayKey } from '../lib/format';
import { WatchSessionModel } from './models/WatchSessionModel';
import type { TrainingSyncRecord } from './training-sync-plan';

// Story 12.3 AC7 — the local-first training API the session screens
// (Stories 12.4–12.6) build on. Everything reads and writes WatermelonDB
// only; every write marks the row for the versioned sync
// (training-sync-plan.ts) and kicks runSync(), which is a no-op offline and
// pushes + re-hydrates when the PC is reachable. Trees come back in the API's
// own WorkoutLog shape so screens and formatters don't care where data
// came from.

export class DuplicateExerciseError extends Error {
  constructor() {
    super('An exercise with this name already exists');
    this.name = 'DuplicateExerciseError';
  }
}

// A value the server would reject on every sync (VALIDATION_ERROR), which
// would strand the row as pending forever — refused up front instead.
export class InvalidTrainingInputError extends Error {
  constructor(public readonly field: string) {
    super(`Invalid value for ${field}`);
    this.name = 'InvalidTrainingInputError';
  }
}

export class MissingSetMetricError extends Error {
  constructor(public readonly metric: string) {
    super(`A completed set needs ${metric}`);
    this.name = 'MissingSetMetricError';
  }
}

type Metric = 'reps' | 'weightKg' | 'durationSec' | 'distanceM' | 'elevationM' | 'rpe' | 'holdSec';
export type SetValues = Partial<Record<Metric, number | null>>;

// Client copy of apps/api/src/lib/workout-set-rules.ts's table. The server
// rejects a mismatching set (INVALID_SET_FOR_EXERCISE) and that rejection
// would repeat on every sync, stranding the set as pending forever — so the
// phone never writes one in the first place.
// Mel, 2026-09-29: every field on every type (lib/set-fields.ts).
const ANY: readonly Metric[] = ['reps', 'weightKg', 'durationSec', 'distanceM', 'elevationM', 'rpe', 'holdSec'];
const ALLOWED: Record<ExerciseTrackingType, readonly Metric[]> = {
  WEIGHT_REPS: ANY,
  BODYWEIGHT_REPS: ANY,
  DURATION: ANY,
  DISTANCE: ANY,
};
// A completed set needs at least one value, whatever the type (the API's
// workout-set-rules.ts since 2026-09-29).
const VALUE_METRICS: readonly Metric[] = ['reps', 'weightKg', 'durationSec', 'distanceM', 'elevationM', 'holdSec'];
const METRICS: readonly Metric[] = ['reps', 'weightKg', 'durationSec', 'distanceM', 'elevationM', 'rpe', 'holdSec'];

// Same bounds as the API's zod schemas (workout-schema.ts, exercise-schema.ts,
// training-sync-schema.ts).
const SET_BOUNDS: Record<Metric, { min: number; max: number; integer: boolean; exclusiveMin?: boolean }> = {
  reps: { min: 0, max: 10_000, integer: true },
  weightKg: { min: -500, max: 2_000, integer: false },
  durationSec: { min: 0, max: 86_400, integer: true, exclusiveMin: true },
  distanceM: { min: 0, max: 1_000_000, integer: false, exclusiveMin: true },
  elevationM: { min: 0, max: 20_000, integer: false },
  rpe: { min: 1, max: 10, integer: true },
  holdSec: { min: 0, max: 86_400, integer: true, exclusiveMin: true },
};

function assertNumber(
  field: string,
  value: number | null | undefined,
  min: number,
  max: number,
  integer: boolean,
  exclusiveMin = false,
): void {
  if (value === null || value === undefined) {
    return;
  }
  const belowMin = exclusiveMin ? value <= min : value < min;
  if (!Number.isFinite(value) || (integer && !Number.isInteger(value)) || value > max || belowMin) {
    throw new InvalidTrainingInputError(field);
  }
}

function assertSetBounds(values: SetValues): void {
  for (const metric of METRICS) {
    const bounds = SET_BOUNDS[metric];
    assertNumber(metric, values[metric], bounds.min, bounds.max, bounds.integer, bounds.exclusiveMin);
  }
}

function cleanName(field: string, raw: string): string {
  const name = raw.trim().normalize('NFC');
  if (name.length < 1 || name.length > 100) {
    throw new InvalidTrainingInputError(field);
  }
  return name;
}

function assertText(field: string, value: string | null | undefined, max: number): void {
  if (value !== null && value !== undefined && value.trim().length > max) {
    throw new InvalidTrainingInputError(field);
  }
}

// A fresh random idempotency key per change — see training-sync-plan.ts.
function touch(record: TrainingSyncRecord): void {
  record.syncKey = newId();
  record.pendingSync = true;
  record.updatedAt = new Date();
}

function initSync(record: TrainingSyncRecord): void {
  record.syncKey = newId();
  record.pendingSync = true;
  record.deleted = false;
  record.updatedAt = new Date();
}

function afterWrite(): void {
  void runSync();
}

// ---------------------------------------------------------------- reads

const alive = Q.where('deleted', false);

function toApiExercise(record: ExerciseModel): Exercise {
  return {
    id: record.id,
    name: record.name,
    trackingType: record.trackingType,
    restSeconds: record.restSeconds,
    isSeeded: record.isSeeded,
    archived: record.archivedAt !== null,
    muscles: record.muscles,
    coach: record.coach,
    coachNotes: record.coachNotes ?? null,
    settings: record.settings ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function toApiSet(record: WorkoutSetModel): WorkoutSet {
  return {
    id: record.id,
    position: record.position,
    reps: record.reps,
    weightKg: record.weightKg,
    durationSec: record.durationSec,
    distanceM: record.distanceM,
    elevationM: record.elevationM,
    rpe: record.rpe,
    variant: record.variant ?? null,
    holdSec: record.holdSec ?? null,
    completedAt: record.completedAt ? record.completedAt.toISOString() : null,
  };
}

async function buildTree(log: WorkoutLogModel): Promise<WorkoutLog> {
  const entries = await database
    .get<WorkoutExerciseModel>('workout_exercises')
    .query(Q.where('workout_log_id', log.id), alive, Q.sortBy('position', Q.asc))
    .fetch();
  const exerciseIds = [...new Set(entries.map((entry) => entry.exerciseId))];
  const [exercises, sets] = await Promise.all([
    database
      .get<ExerciseModel>('exercises')
      .query(Q.where('id', Q.oneOf(exerciseIds)))
      .fetch(),
    database
      .get<WorkoutSetModel>('workout_sets')
      .query(
        Q.where('workout_exercise_id', Q.oneOf(entries.map((entry) => entry.id))),
        alive,
        Q.sortBy('position', Q.asc),
      )
      .fetch(),
  ]);
  const exerciseById = new Map(exercises.map((exercise) => [exercise.id, exercise]));

  return {
    id: log.id,
    userId: '',
    date: log.date,
    name: log.name,
    startedAt: log.startedAt ? log.startedAt.toISOString() : null,
    endedAt: log.endedAt ? log.endedAt.toISOString() : null,
    note: log.note,
    perceivedEffort: log.perceivedEffort,
    soreness: log.soreness ?? null,
    sorenessNote: log.sorenessNote ?? null,
    coachReview: log.coachReview ?? null,
    exercises: entries.flatMap((entry) => {
      const exercise = exerciseById.get(entry.exerciseId);
      // An entry whose exercise isn't in the mirror yet can't be rendered.
      if (!exercise) {
        return [];
      }
      return [
        {
          id: entry.id,
          position: entry.position,
          note: entry.note,
          supersetId: entry.supersetId ?? null,
          restSeconds: entry.restSeconds ?? null,
          section: entry.section ?? null,
          exercise: toApiExercise(exercise),
          sets: sets.filter((set) => set.workoutExerciseId === entry.id).map(toApiSet),
        },
      ];
    }),
    createdAt: log.createdAt.toISOString(),
    updatedAt: log.updatedAt.toISOString(),
  };
}

export async function listWorkouts(): Promise<WorkoutLog[]> {
  const logs = await database
    .get<WorkoutLogModel>('workout_logs')
    .query(alive, Q.sortBy('date', Q.desc), Q.sortBy('created_at', Q.desc))
    .fetch();
  return Promise.all(logs.map(buildTree));
}

// Story 30.5: the sessions of one name, for the recap's comparison.
export async function workoutsNamed(name: string): Promise<WorkoutLog[]> {
  const logs = await database.get<WorkoutLogModel>('workout_logs').query(Q.where('name', name), alive).fetch();
  return Promise.all(logs.map(buildTree));
}

export async function getWorkoutTree(workoutId: string): Promise<WorkoutLog | null> {
  const [log] = await database.get<WorkoutLogModel>('workout_logs').query(Q.where('id', workoutId), alive).fetch();
  return log ? buildTree(log) : null;
}

export async function listExercises({ includeArchived = false } = {}): Promise<Exercise[]> {
  const conditions = includeArchived ? [alive] : [alive, Q.where('archived_at', null)];
  const records = await database
    .get<ExerciseModel>('exercises')
    .query(...conditions)
    .fetch();
  return records.map(toApiExercise).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

// FR-30: the *completed* sets of this exercise in the most recent other
// session where it was actually performed — shown as placeholders while
// logging. Only sessions strictly before the current one count (same-day
// sessions created later are ignored), and a "Refaire" pre-fill that was never
// performed is skipped in favour of the last real one. Offline by
// construction: it only reads the local mirror.
// Story 30.2: only like with like — skill work with skill work, a warm-up or
// stretches with the same, training with training.
export async function previousPerformance(
  exerciseId: string,
  currentWorkoutId: string,
  mode: SectionMode = 'standard',
): Promise<WorkoutSet[]> {
  return (await recentPerformances(exerciseId, currentWorkoutId, 1, mode))[0] ?? [];
}

// The same, for the `count` latest such sessions, newest first (the coach's
// progression advice looks at two).
export async function recentPerformances(
  exerciseId: string,
  currentWorkoutId: string,
  count: number,
  mode: SectionMode = 'standard',
): Promise<WorkoutSet[][]> {
  const current = await database.get<WorkoutLogModel>('workout_logs').find(currentWorkoutId);
  const entries = (
    await database
      .get<WorkoutExerciseModel>('workout_exercises')
      .query(Q.where('exercise_id', exerciseId), Q.where('workout_log_id', Q.notEq(currentWorkoutId)), alive)
      .fetch()
  ).filter((entry) => sectionMode(entry.section) === mode);
  if (entries.length === 0) {
    return [];
  }
  const logs = await database
    .get<WorkoutLogModel>('workout_logs')
    .query(Q.where('id', Q.oneOf([...new Set(entries.map((entry) => entry.workoutLogId))])), alive)
    .fetch();
  const result: WorkoutSet[][] = [];
  const earlier = logs
    .filter(
      (log) =>
        log.date < current.date || (log.date === current.date && log.createdAt.getTime() < current.createdAt.getTime()),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.getTime() - a.createdAt.getTime());

  for (const log of earlier) {
    const logEntries = entries.filter((entry) => entry.workoutLogId === log.id).sort((a, b) => a.position - b.position);
    const sets = await database
      .get<WorkoutSetModel>('workout_sets')
      .query(
        Q.where('workout_exercise_id', Q.oneOf(logEntries.map((entry) => entry.id))),
        Q.where('completed_at', Q.notEq(null)),
        alive,
      )
      .fetch();
    if (sets.length > 0) {
      const entryOrder = new Map(logEntries.map((entry) => [entry.id, entry.position]));
      result.push(
        sets
          .sort(
            (a, b) =>
              (entryOrder.get(a.workoutExerciseId) ?? 0) - (entryOrder.get(b.workoutExerciseId) ?? 0) ||
              a.position - b.position,
          )
          .map(toApiSet),
      );
      if (result.length >= count) {
        break;
      }
    }
  }
  return result;
}

export interface HistorySession<S extends WorkoutSet = WorkoutSet> {
  workoutId: string;
  name: string;
  date: string;
  createdAt: string;
  sets: S[];
}

// Story 12.6: every session where this exercise has completed sets, newest
// first, with those sets in order (progression screen; offline).
// Story 30.2: `sessions` leaves out warm-ups, skill work and stretches (what
// records and progression read); `all` has every set, with its section; `skill`
// the skill sets alone (the best hold's curve).
export async function exerciseHistory(exerciseId: string): Promise<{
  exercise: Exercise | null;
  sessions: HistorySession[];
  all: HistorySession<WorkoutSet & { section: string | null }>[];
  skill: HistorySession[];
}> {
  const exerciseRecord = await database.get<ExerciseModel>('exercises').query(Q.where('id', exerciseId), alive).fetch();
  const exercise = exerciseRecord[0] ? toApiExercise(exerciseRecord[0]) : null;
  const entries = await database
    .get<WorkoutExerciseModel>('workout_exercises')
    .query(Q.where('exercise_id', exerciseId), alive)
    .fetch();
  if (entries.length === 0) {
    return { exercise, sessions: [], all: [], skill: [] };
  }
  const logs = await database
    .get<WorkoutLogModel>('workout_logs')
    .query(Q.where('id', Q.oneOf([...new Set(entries.map((entry) => entry.workoutLogId))])), alive)
    .fetch();
  const sets = await database
    .get<WorkoutSetModel>('workout_sets')
    .query(
      Q.where('workout_exercise_id', Q.oneOf(entries.map((entry) => entry.id))),
      Q.where('completed_at', Q.notEq(null)),
      alive,
    )
    .fetch();
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));
  const all = logs
    .map((log) => ({
      workoutId: log.id,
      name: log.name,
      date: log.date,
      createdAt: log.createdAt.toISOString(),
      sets: sets
        .filter((set) => entryById.get(set.workoutExerciseId)?.workoutLogId === log.id)
        .sort(
          (a, b) =>
            (entryById.get(a.workoutExerciseId)?.position ?? 0) - (entryById.get(b.workoutExerciseId)?.position ?? 0) ||
            a.position - b.position,
        )
        .map((set) => ({ ...toApiSet(set), section: entryById.get(set.workoutExerciseId)?.section ?? null })),
    }))
    .filter((session) => session.sets.length > 0)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const only = (keep: (section: string | null) => boolean): HistorySession[] =>
    all
      .map((session) => ({ ...session, sets: session.sets.filter((set) => keep(set.section)) }))
      .filter((session) => session.sets.length > 0);
  return {
    exercise,
    sessions: only((section) => !excludedFromProgress(section)),
    all,
    skill: only((section) => sectionMode(section) === 'skill'),
  };
}

// ---------------------------------------------------------------- writes

async function findAlive<T extends TrainingSyncRecord>(table: string, id: string): Promise<T> {
  const record = await database.get<T>(table).find(id);
  if (record.deleted) {
    throw new Error(`${table} ${id} was deleted`);
  }
  return record;
}

// Must be called inside database.write so two quick taps can't both read the
// same "last" position; tombstoned siblings don't count.
async function nextPosition(
  table: 'workout_exercises' | 'workout_sets',
  parentColumn: string,
  parentId: string,
): Promise<number> {
  const siblings = await database
    .get<WorkoutExerciseModel | WorkoutSetModel>(table)
    .query(Q.where(parentColumn, parentId), alive)
    .fetch();
  return siblings.reduce((max, sibling) => Math.max(max, sibling.position + 1), 0);
}

// Keeps only the metrics this tracking type allows, and only those the
// caller actually passed: an update of `{ reps: 8 }` must not wipe the load.
// Negative loads (assistance) only make sense on bodyweight/hold exercises.
function sanitize(values: SetValues, trackingType: ExerciseTrackingType): SetValues {
  const allowed = ALLOWED[trackingType];
  const result: SetValues = {};
  for (const metric of METRICS) {
    if (metric in values && allowed.includes(metric)) {
      result[metric] = values[metric] ?? null;
    }
  }
  const load = result.weightKg;
  if (load !== undefined && load !== null && load < 0 && !['BODYWEIGHT_REPS', 'DURATION'].includes(trackingType)) {
    result.weightKg = null;
  }
  return result;
}

export async function createWorkout(input: { name: string; date: string; startedAt?: Date }): Promise<string> {
  const name = cleanName('name', input.name);
  const id = newId();
  await database.write(async () => {
    await database.get<WorkoutLogModel>('workout_logs').create((log) => {
      log._raw.id = id;
      log.date = input.date;
      log.name = name;
      // Not started yet: the session screen's "Commencer" sets it, so
      // exercises can be prepared before the clock runs.
      log.startedAt = input.startedAt ?? null;
      log.endedAt = null;
      log.note = null;
      log.perceivedEffort = null;
      log.soreness = null;
      log.sorenessNote = null;
      initSync(log as WorkoutLogModel & TrainingSyncRecord);
    });
  });
  afterWrite();
  return id;
}

// "Refaire": same name, exercises and set values, every set uncompleted.
export async function repeatWorkout(fromWorkoutId: string, date: string): Promise<string> {
  const source = await getWorkoutTree(fromWorkoutId);
  if (!source) {
    throw new Error(`workout ${fromWorkoutId} not found`);
  }
  const id = newId();
  await database.write(async () => {
    const batch: Model[] = [
      database.get<WorkoutLogModel>('workout_logs').prepareCreate((log) => {
        log._raw.id = id;
        log.date = date;
        log.name = source.name;
        log.startedAt = null;
        log.endedAt = null;
        log.note = null;
        log.perceivedEffort = null;
        log.soreness = null;
        log.sorenessNote = null;
        initSync(log as WorkoutLogModel & TrainingSyncRecord);
      }),
    ];
    // The same supersets, under new ids.
    const groups = new Map<string, string>();
    // Mel, 2026-11-02 — a session condensed from two holds an exercise twice;
    // « Refaire » copies it once: where it has the most sets, at its first place.
    const fullest = new Map<string, (typeof source.exercises)[number]>();
    // Story 30.2: once per section — push-ups warm up and are trained.
    const keyOf = (entry: (typeof source.exercises)[number]) => `${entry.exercise.id}|${sectionIdOf(entry)}`;
    for (const entry of source.exercises) {
      const held = fullest.get(keyOf(entry));
      if (!held || entry.sets.length > held.sets.length) fullest.set(keyOf(entry), entry);
    }
    const seen = new Set<string>();
    const once = source.exercises.flatMap((entry) => {
      if (seen.has(keyOf(entry))) return [];
      seen.add(keyOf(entry));
      return [fullest.get(keyOf(entry))!];
    });
    once.forEach((entry, position) => {
      const entryId = newId();
      let supersetId: string | null = null;
      if (entry.supersetId) {
        supersetId = groups.get(entry.supersetId) ?? newId();
        groups.set(entry.supersetId, supersetId);
      }
      batch.push(
        database.get<WorkoutExerciseModel>('workout_exercises').prepareCreate((record) => {
          record._raw.id = entryId;
          record.workoutLogId = id;
          record.exerciseId = entry.exercise.id;
          record.position = position;
          record.note = null;
          record.supersetId = supersetId;
          record.restSeconds = entry.restSeconds ?? null;
          record.section = entry.section ?? null;
          initSync(record as WorkoutExerciseModel & TrainingSyncRecord);
        }),
      );
      entry.sets.forEach((set, setPosition) => {
        batch.push(
          database.get<WorkoutSetModel>('workout_sets').prepareCreate((record) => {
            record._raw.id = newId();
            record.workoutExerciseId = entryId;
            record.position = setPosition;
            record.reps = set.reps;
            record.weightKg = set.weightKg;
            record.durationSec = set.durationSec;
            record.distanceM = set.distanceM;
            record.elevationM = set.elevationM;
            record.rpe = null;
            record.variant = set.variant ?? null;
            record.holdSec = set.holdSec ?? null;
            record.completedAt = null;
            initSync(record as WorkoutSetModel & TrainingSyncRecord);
          }),
        );
      });
    });
    await database.batch(...batch);
  });
  afterWrite();
  return id;
}

export async function addExercise(
  workoutId: string,
  exerciseId: string,
  section: string | null = null,
): Promise<string> {
  const id = newId();
  await database.write(async () => {
    const position = await nextPosition('workout_exercises', 'workout_log_id', workoutId);
    await database.get<WorkoutExerciseModel>('workout_exercises').create((record) => {
      record._raw.id = id;
      record.workoutLogId = workoutId;
      record.exerciseId = exerciseId;
      record.position = position;
      record.note = null;
      record.section = section;
      initSync(record as WorkoutExerciseModel & TrainingSyncRecord);
    });
  });
  afterWrite();
  return id;
}

async function entryInfo(
  workoutExerciseId: string,
): Promise<{ trackingType: ExerciseTrackingType; section: string | null }> {
  const entry = await findAlive<WorkoutExerciseModel & TrainingSyncRecord>('workout_exercises', workoutExerciseId);
  const exercise = await database.get<ExerciseModel>('exercises').find(entry.exerciseId);
  return { trackingType: exercise.trackingType, section: entry.section ?? null };
}

// What a checked set lacks. Story 30.2: nothing in a warm-up or stretches; the
// practice time in skill work; elsewhere one value, whichever.
function missingRequired(section: string | null, set: Record<Metric, number | null>): string | undefined {
  const mode = sectionMode(section);
  if (mode === 'list') return undefined;
  if (mode === 'skill') return set.durationSec === null ? 'durationSec' : undefined;
  return VALUE_METRICS.some((metric) => set[metric] !== null) ? undefined : 'value';
}

// Creates a set at the end of an exercise entry, or updates one (the entry is
// then the set's own — never trusted from the caller). Fields outside the
// exercise's tracking type are dropped (see ALLOWED); out-of-bounds values
// and clearing a completed set's primary metric are refused, since the
// server would reject them on every sync.
export async function upsertSet(
  target: { workoutExerciseId: string } | { setId: string },
  values: SetValues,
): Promise<string> {
  assertSetBounds(values);
  let id = '';
  await database.write(async () => {
    if ('setId' in target) {
      const record = await findAlive<WorkoutSetModel & TrainingSyncRecord>('workout_sets', target.setId);
      const { trackingType, section } = await entryInfo(record.workoutExerciseId);
      const clean = sanitize(values, trackingType);
      if (record.completedAt !== null) {
        const merged = {} as Record<Metric, number | null>;
        for (const metric of METRICS) {
          merged[metric] = metric in clean ? (clean[metric] ?? null) : record[metric];
        }
        // Refused when the edit takes it away — not for a set already without
        // it (moved into skill work after its check). Left without any value,
        // it is refused all the same: the server would never take it.
        const missing = missingRequired(section, merged);
        const emptied = sectionMode(section) !== 'list' && VALUE_METRICS.every((metric) => merged[metric] === null);
        if (missing && (emptied || !missingRequired(section, record))) {
          throw new MissingSetMetricError(missing);
        }
      }
      await record.update((r) => {
        for (const metric of METRICS) {
          if (metric in clean) {
            r[metric] = clean[metric] ?? null;
          }
        }
        touch(r);
      });
      id = record.id;
      return;
    }
    const { trackingType } = await entryInfo(target.workoutExerciseId);
    const clean = sanitize(values, trackingType);
    const position = await nextPosition('workout_sets', 'workout_exercise_id', target.workoutExerciseId);
    // Mel, 2026-10-23 — a new set keeps the last one's variant (a whole
    // exercise in tempo: chosen once).
    const last = (
      await database
        .get<WorkoutSetModel>('workout_sets')
        .query(Q.where('workout_exercise_id', target.workoutExerciseId), alive)
        .fetch()
    ).sort((a, b) => b.position - a.position)[0];
    id = newId();
    await database.get<WorkoutSetModel>('workout_sets').create((record) => {
      record._raw.id = id;
      record.workoutExerciseId = target.workoutExerciseId;
      record.position = position;
      for (const metric of METRICS) {
        record[metric] = clean[metric] ?? null;
      }
      record.variant = last?.variant ?? null;
      record.completedAt = null;
      initSync(record as WorkoutSetModel & TrainingSyncRecord);
    });
  });
  afterWrite();
  return id;
}

// Throws MissingSetMetricError when checking off a set that lacks its
// primary metric — the server would reject it on every sync.
export async function setCompleted(setId: string, completed: boolean, at: Date = new Date()): Promise<void> {
  await database.write(async () => {
    // Read inside the writer: a concurrent upsertSet can't clear the metric
    // between this check and the update.
    const record = await findAlive<WorkoutSetModel & TrainingSyncRecord>('workout_sets', setId);
    if (completed) {
      const missing = missingRequired((await entryInfo(record.workoutExerciseId)).section, record);
      if (missing) {
        throw new MissingSetMetricError(missing);
      }
    }
    await record.update((r) => {
      r.completedAt = completed ? at : null;
      touch(r);
    });
  });
  afterWrite();
}

async function tombstone(record: TrainingSyncRecord): Promise<void> {
  await record.update((r) => {
    (r as TrainingSyncRecord).deleted = true;
    touch(r as TrainingSyncRecord);
  });
}

export async function deleteSet(setId: string): Promise<void> {
  const record = await findAlive<WorkoutSetModel & TrainingSyncRecord>('workout_sets', setId);
  await database.write(() => tombstone(record));
  afterWrite();
}

// Mel, 2026-12-03 — a plan of sets (lib/set-plans.ts: a ladder, a
// pyramid…): the sets not done yet give way to the plan's, filled in; the
// sets already done stay.
export async function replaceOpenSets(workoutExerciseId: string, sets: readonly SetValues[]): Promise<void> {
  const pending = await database
    .get<WorkoutSetModel>('workout_sets')
    .query(Q.where('workout_exercise_id', workoutExerciseId), alive)
    .fetch();
  for (const set of pending.filter((candidate) => candidate.completedAt === null)) {
    await deleteSet(set.id);
  }
  for (const values of sets) {
    await upsertSet({ workoutExerciseId }, values);
  }
}

// The server cascades an entry's (or a log's) sets, so local children are
// simply dropped rather than each sent as its own delete.
async function destroyChildrenOfEntries(entryIds: string[]): Promise<void> {
  const sets = await database
    .get<WorkoutSetModel>('workout_sets')
    .query(Q.where('workout_exercise_id', Q.oneOf(entryIds)))
    .fetch();
  await database.batch(...sets.map((set) => set.prepareDestroyPermanently()));
}

export async function removeExercise(workoutExerciseId: string): Promise<void> {
  const record = await findAlive<WorkoutExerciseModel & TrainingSyncRecord>('workout_exercises', workoutExerciseId);
  await database.write(async () => {
    await destroyChildrenOfEntries([record.id]);
    await tombstone(record);
    // A superset left with one exercise is a plain exercise again.
    await relayout(record.workoutLogId, (entries) => entries);
  });
  afterWrite();
}

type EntryRecord = WorkoutExerciseModel & TrainingSyncRecord;

// Mel, 2026-10-06 — a session's entries as blocks: a superset (entries next
// to each other sharing a supersetId) or a lone exercise.
function blocks(entries: EntryRecord[]): EntryRecord[][] {
  const result: EntryRecord[][] = [];
  for (const entry of entries) {
    const last = result[result.length - 1];
    if (last && entry.supersetId && last[0]!.supersetId === entry.supersetId) last.push(entry);
    else result.push([entry]);
  }
  return result;
}

interface EntryChange {
  supersetId?: string | null;
  restSeconds?: number | null;
  section?: string | null;
}

// Must run inside database.write. Reorders a session's alive entries with
// `arrange` (handed them in position order), then renumbers them 0…n and
// turns a superset of one back into a plain exercise; only the entries that
// change are synced. `changes` sets an entry's superset fields on the way.
async function relayout(
  workoutLogId: string,
  arrange: (entries: EntryRecord[]) => EntryRecord[],
  changes: Map<string, EntryChange> = new Map(),
): Promise<void> {
  const entries = await database
    .get<EntryRecord>('workout_exercises')
    .query(Q.where('workout_log_id', workoutLogId), alive, Q.sortBy('position', Q.asc))
    .fetch();
  const ordered = arrange(entries);
  const groupOf = (entry: EntryRecord) => {
    const change = changes.get(entry.id);
    return change && change.supersetId !== undefined ? change.supersetId : entry.supersetId;
  };
  const sizes = new Map<string, number>();
  for (const entry of ordered) {
    const group = groupOf(entry);
    if (group) sizes.set(group, (sizes.get(group) ?? 0) + 1);
  }
  const updates = ordered.flatMap((entry, position) => {
    const change = changes.get(entry.id) ?? {};
    const group = groupOf(entry);
    const supersetId = group && (sizes.get(group) ?? 0) > 1 ? group : null;
    const restSeconds =
      supersetId === null ? null : change.restSeconds !== undefined ? change.restSeconds : (entry.restSeconds ?? null);
    const section = change.section !== undefined ? change.section : (entry.section ?? null);
    if (
      entry.position === position &&
      (entry.supersetId ?? null) === supersetId &&
      (entry.restSeconds ?? null) === restSeconds &&
      (entry.section ?? null) === section
    ) {
      return [];
    }
    return [
      entry.prepareUpdate((r) => {
        r.position = position;
        r.supersetId = supersetId;
        r.restSeconds = restSeconds;
        r.section = section;
        touch(r);
      }),
    ];
  });
  if (updates.length > 0) await database.batch(...updates);
}

// The next block (a lone exercise or a whole superset) joins this entry's
// superset — one is made if it has none.
export async function joinNextIntoSuperset(workoutExerciseId: string): Promise<void> {
  const record = await findAlive<EntryRecord>('workout_exercises', workoutExerciseId);
  await database.write(async () => {
    const changes = new Map<string, { supersetId?: string | null }>();
    await relayout(
      record.workoutLogId,
      (entries) => {
        // Story 30.2: the next one is the next shown, in the same section.
        const shown = orderBySection(entries);
        const all = blocks(shown);
        const index = all.findIndex((block) => block.some((entry) => entry.id === record.id));
        const next = all[index + 1];
        if (index < 0 || !next || sectionIdOf(next[0]!) !== sectionIdOf(record)) return entries;
        const group = record.supersetId ?? newId();
        for (const entry of [...all[index]!, ...next]) changes.set(entry.id, { supersetId: group });
        return shown;
      },
      changes,
    );
  });
  afterWrite();
}

// Out of its superset, placed right after it.
export async function leaveSuperset(workoutExerciseId: string): Promise<void> {
  const record = await findAlive<EntryRecord>('workout_exercises', workoutExerciseId);
  if (!record.supersetId) return;
  await database.write(async () => {
    await relayout(
      record.workoutLogId,
      (entries) => {
        const rest = entries.filter((entry) => entry.id !== record.id);
        let at = rest.length;
        for (let i = rest.length - 1; i >= 0; i -= 1) {
          if (rest[i]!.supersetId === record.supersetId) {
            at = i + 1;
            break;
          }
        }
        return [...rest.slice(0, at), record, ...rest.slice(at)];
      },
      new Map([[record.id, { supersetId: null }]]),
    );
  });
  afterWrite();
}

// This entry's own rest inside its superset (0: straight on).
export async function setEntryRest(workoutExerciseId: string, restSeconds: number | null): Promise<void> {
  assertNumber('restSeconds', restSeconds, 0, 3_600, true);
  const record = await findAlive<EntryRecord>('workout_exercises', workoutExerciseId);
  await database.write(async () => {
    await record.update((r) => {
      r.restSeconds = restSeconds;
      touch(r);
    });
  });
  afterWrite();
}

// A new entry at the end of a superset.
export async function addExerciseToSuperset(
  workoutId: string,
  exerciseId: string,
  supersetId: string,
): Promise<string> {
  const id = newId();
  await database.write(async () => {
    const [member] = await database
      .get<WorkoutExerciseModel>('workout_exercises')
      .query(Q.where('workout_log_id', workoutId), Q.where('superset_id', supersetId), alive)
      .fetch();
    const created = await database.get<WorkoutExerciseModel>('workout_exercises').create((record) => {
      record._raw.id = id;
      record.workoutLogId = workoutId;
      record.exerciseId = exerciseId;
      record.position = 10_000;
      record.note = null;
      record.supersetId = supersetId;
      record.restSeconds = null;
      record.section = member?.section ?? null;
      initSync(record as WorkoutExerciseModel & TrainingSyncRecord);
    });
    await relayout(workoutId, (entries) => {
      const rest = entries.filter((entry) => entry.id !== created.id);
      let at = rest.length;
      for (let i = rest.length - 1; i >= 0; i -= 1) {
        if (rest[i]!.supersetId === supersetId) {
          at = i + 1;
          break;
        }
      }
      return [...rest.slice(0, at), created as EntryRecord, ...rest.slice(at)];
    });
  });
  afterWrite();
  return id;
}

// Saved exercises brought into a session, at its end and in `section`, their
// sets to do (unchecked). `linked`: in the superset of the one above. An
// exercise deleted since is left out; returns how many came in.
async function addSavedExercises(
  workoutId: string,
  exercises: ReadonlyArray<SavedSuperset['exercises'][number] & { linked: boolean }>,
  section: string | null,
): Promise<number> {
  const known = new Set(
    (
      await database
        .get<ExerciseModel>('exercises')
        .query(Q.where('id', Q.oneOf(exercises.map((entry) => entry.exerciseId))))
        .fetch()
    ).map((exercise) => exercise.id),
  );
  // Runs of linked exercises, among the ones still there.
  const runs: Array<Array<SavedSuperset['exercises'][number]>> = [];
  let open = false;
  for (const entry of exercises) {
    if (!entry.linked) open = false;
    if (!known.has(entry.exerciseId)) continue;
    if (open) runs[runs.length - 1]!.push(entry);
    else runs.push([entry]);
    open = true;
  }
  const count = runs.reduce((sum, run) => sum + run.length, 0);
  if (count === 0) return 0;
  await database.write(async () => {
    let position = await nextPosition('workout_exercises', 'workout_log_id', workoutId);
    const batch: Model[] = [];
    for (const run of runs) {
      // A lone exercise left is not a superset.
      const supersetId = run.length > 1 ? newId() : null;
      for (const entry of run) {
        const entryId = newId();
        const at = position++;
        batch.push(
          database.get<WorkoutExerciseModel>('workout_exercises').prepareCreate((record) => {
            record._raw.id = entryId;
            record.workoutLogId = workoutId;
            record.exerciseId = entry.exerciseId;
            record.position = at;
            record.note = null;
            record.supersetId = supersetId;
            record.restSeconds = supersetId ? entry.restSeconds : null;
            record.section = section;
            initSync(record as WorkoutExerciseModel & TrainingSyncRecord);
          }),
        );
        // A warm-up item is checked on its sets: never without one.
        const targets = entry.sets.length > 0 || sectionMode(section) !== 'list' ? entry.sets : [EMPTY_TARGET];
        targets.forEach((set, setPosition) => {
          batch.push(
            database.get<WorkoutSetModel>('workout_sets').prepareCreate((record) => {
              record._raw.id = newId();
              record.workoutExerciseId = entryId;
              record.position = setPosition;
              record.reps = set.reps;
              record.weightKg = set.weightKg;
              record.durationSec = set.durationSec;
              record.distanceM = set.distanceM;
              record.elevationM = set.elevationM;
              record.rpe = null;
              record.variant = set.variant;
              record.holdSec = null;
              record.completedAt = null;
              initSync(record as WorkoutSetModel & TrainingSyncRecord);
            }),
          );
        });
      }
    }
    await database.batch(...batch);
  });
  afterWrite();
  return count;
}

const EMPTY_TARGET: SavedSuperset['exercises'][number]['sets'][number] = {
  reps: null,
  weightKg: null,
  durationSec: null,
  distanceM: null,
  elevationM: null,
  variant: null,
};

// Mel, 2026-11-04 — a saved superset brought into a session.
export async function addSavedSuperset(workoutId: string, saved: SavedSuperset): Promise<number> {
  return addSavedExercises(
    workoutId,
    saved.exercises.map((entry, index) => ({ ...entry, linked: index > 0 })),
    null,
  );
}

// Story 30.2 — a saved block brought into its section.
export async function addSavedBlock(workoutId: string, block: SavedBlock): Promise<number> {
  return addSavedExercises(workoutId, block.exercises, storedSection(block.section));
}

// Story 30.2 — an exercise (its whole superset) moved to another section, at
// its end. Leaving a warm-up or stretches, a set checked without any value is
// unchecked: the PC would refuse it there.
export async function setEntrySection(workoutExerciseId: string, sectionId: string): Promise<void> {
  const record = await findAlive<EntryRecord>('workout_exercises', workoutExerciseId);
  const section = storedSection(sectionId);
  if ((record.section ?? null) === section) return;
  await database.write(async () => {
    const entries = await database
      .get<EntryRecord>('workout_exercises')
      .query(Q.where('workout_log_id', record.workoutLogId), alive)
      .fetch();
    const members = entries.filter(
      (entry) => entry.id === record.id || (!!record.supersetId && entry.supersetId === record.supersetId),
    );
    const ids = new Set(members.map((entry) => entry.id));
    await relayout(
      record.workoutLogId,
      (all) => [...all.filter((entry) => !ids.has(entry.id)), ...all.filter((entry) => ids.has(entry.id))],
      new Map(members.map((entry) => [entry.id, { section }])),
    );
    if (sectionMode(section) === 'list') return;
    const sets = await database
      .get<WorkoutSetModel & TrainingSyncRecord>('workout_sets')
      .query(Q.where('workout_exercise_id', Q.oneOf([...ids])), alive)
      .fetch();
    for (const set of sets) {
      if (set.completedAt === null || VALUE_METRICS.some((metric) => set[metric] !== null)) continue;
      await set.update((r) => {
        r.completedAt = null;
        touch(r);
      });
    }
  });
  afterWrite();
}

// Mel, 2026-10-10 — the session's exercises dragged into a new order, block
// by block (a superset moves whole): `firstIds`, each block's first entry in
// the new order; a block not named keeps its place at the end.
export async function reorderBlocks(workoutLogId: string, firstIds: string[]): Promise<void> {
  await database.write(async () => {
    await relayout(workoutLogId, (entries) => {
      const all = blocks(entries);
      const byFirst = new Map(all.map((block) => [block[0]!.id, block]));
      const moved = firstIds.flatMap((id) => byFirst.get(id) ?? []);
      const named = new Set(firstIds);
      return [...moved, ...all.filter((block) => !named.has(block[0]!.id)).flat()];
    });
  });
  afterWrite();
}

// Mel, 2026-11-11 — « certains supersets doivent avoir un temps de repos
// entre les exos, et tous n'ont pas le même »: a superset's two rests, kept
// on its exercises — between its exercises on all but the last (null or 0:
// straight on), after each round on the last (null: the usual one).
export interface SupersetRests {
  between: number | null;
  round: number | null;
}

export function supersetRestsOf(members: ReadonlyArray<{ restSeconds?: number | null }>): SupersetRests {
  const inner = members
    .slice(0, -1)
    .map((member) => member.restSeconds ?? null)
    .filter((value): value is number => value !== null);
  return { between: inner[0] ?? null, round: members.at(-1)?.restSeconds ?? null };
}

function supersetRestChanges(
  members: ReadonlyArray<{ id: string }>,
  rests: SupersetRests,
): Array<[string, number | null]> {
  return members.map((member, index) => [member.id, index === members.length - 1 ? rests.round : rests.between]);
}

export async function setSupersetRests(workoutLogId: string, supersetId: string, rests: SupersetRests): Promise<void> {
  assertNumber('restSeconds', rests.between, 0, 3_600, true);
  assertNumber('restSeconds', rests.round, 0, 3_600, true);
  await database.write(async () => {
    const members = await database
      .get<EntryRecord>('workout_exercises')
      .query(
        Q.where('workout_log_id', workoutLogId),
        Q.where('superset_id', supersetId),
        alive,
        Q.sortBy('position', Q.asc),
      )
      .fetch();
    const values = new Map(supersetRestChanges(members, rests));
    await database.batch(
      ...members
        .filter((member) => (member.restSeconds ?? null) !== values.get(member.id))
        .map((member) =>
          member.prepareUpdate((r) => {
            r.restSeconds = values.get(member.id) ?? null;
            touch(r);
          }),
        ),
    );
  });
  afterWrite();
}

// Mel, 2026-11-11 — « je veux pouvoir ranger les exos dans les supersets »:
// the session's exercises one by one, in their new order, each linked or not
// to the one before it; a run of linked exercises is one superset (it keeps
// the superset id one of them had, so its rest stays). An entry not named
// keeps its place at the end, alone.
export async function arrangeExercises(
  workoutLogId: string,
  rows: ReadonlyArray<{ id: string; linked: boolean }>,
): Promise<void> {
  await database.write(async () => {
    const changes = new Map<string, { supersetId?: string | null; restSeconds?: number | null }>();
    await relayout(
      workoutLogId,
      (entries) => {
        // Each superset's two rests, read before it changes: they follow it.
        const restsBefore = new Map<string, SupersetRests>();
        for (const block of blocks(entries)) {
          const group = block[0]!.supersetId;
          if (group && block.length > 1) restsBefore.set(group, supersetRestsOf(block));
        }
        const byId = new Map(entries.map((entry) => [entry.id, entry]));
        const ordered = rows.flatMap((row) => byId.get(row.id) ?? []);
        const named = new Set(ordered.map((entry) => entry.id));
        // Runs of linked rows.
        const runs: EntryRecord[][] = [];
        rows.forEach((row, index) => {
          const entry = byId.get(row.id);
          if (!entry) return;
          const run = runs[runs.length - 1];
          if (index > 0 && row.linked && run && sectionIdOf(run[0]!) === sectionIdOf(entry)) run.push(entry);
          else runs.push([entry]);
        });
        const used = new Set<string>();
        for (const run of runs) {
          if (run.length < 2) {
            changes.set(run[0]!.id, { supersetId: null });
            continue;
          }
          const kept = run.map((entry) => entry.supersetId).find((group) => group && !used.has(group));
          const group = kept ?? newId();
          used.add(group);
          const rests = restsBefore.get(group) ?? { between: null, round: null };
          for (const [entryId, restSeconds] of supersetRestChanges(run, rests)) {
            changes.set(entryId, { supersetId: group, restSeconds });
          }
        }
        const others = entries.filter((entry) => !named.has(entry.id));
        for (const entry of others) changes.set(entry.id, { supersetId: null });
        return [...ordered, ...others];
      },
      changes,
    );
  });
  afterWrite();
}

export async function deleteWorkout(workoutId: string): Promise<void> {
  const log = await findAlive<WorkoutLogModel & TrainingSyncRecord>('workout_logs', workoutId);
  const entries = await database
    .get<WorkoutExerciseModel>('workout_exercises')
    .query(Q.where('workout_log_id', workoutId))
    .fetch();
  await database.write(async () => {
    await destroyChildrenOfEntries(entries.map((entry) => entry.id));
    await database.batch(...entries.map((entry) => entry.prepareDestroyPermanently()));
    await tombstone(log);
  });
  afterWrite();
}

// Mel, 2026-11-02 — sessions of the same name on the same day condense into
// one: the newest stays (its id may still be in use right after « Terminer »),
// the others' exercises go before its own — twice if done twice — and they
// disappear. Only what was done is kept: a false start's prepared sets, and
// exercises left without a checked set, go. Its duration is the sum: the gap
// between them was no sport, and the calories read it. Returns how many went.
export async function mergeSameDaySessions(): Promise<number> {
  const logs = await database
    .get<WorkoutLogModel & TrainingSyncRecord>('workout_logs')
    .query(alive, Q.where('ended_at', Q.notEq(null)))
    .fetch();
  const groups = new Map<string, Array<WorkoutLogModel & TrainingSyncRecord>>();
  for (const log of logs) {
    const key = `${log.date}|${log.name.trim().toLocaleLowerCase('fr-FR')}`;
    groups.set(key, [...(groups.get(key) ?? []), log]);
  }
  let merged = 0;
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const treesById = new Map<string, Awaited<ReturnType<typeof getWorkoutTree>>>();
    for (const log of group) treesById.set(log.id, await getWorkoutTree(log.id));
    const done = group
      .filter((log) => treesById.get(log.id)?.exercises.some((entry) => entry.sets.some((set) => set.completedAt)))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    if (done.length < 2) continue;
    const target = done[done.length - 1]!;
    const sources = done.slice(0, -1);
    const lengthOf = (log: WorkoutLogModel) =>
      log.startedAt && log.endedAt ? Math.max(0, log.endedAt.getTime() - log.startedAt.getTime()) : 0;
    const longest = done.reduce((best, log) => (lengthOf(log) > lengthOf(best) ? log : best));
    const starts = done.flatMap((log) => (log.startedAt ? [log.startedAt.getTime()] : []));
    const entries = await database
      .get<WorkoutExerciseModel & TrainingSyncRecord>('workout_exercises')
      .query(Q.where('workout_log_id', Q.oneOf(done.map((log) => log.id))), alive)
      .fetch();
    const sets = await database
      .get<WorkoutSetModel & TrainingSyncRecord>('workout_sets')
      .query(Q.where('workout_exercise_id', Q.oneOf(entries.map((entry) => entry.id))), alive)
      .fetch();
    const order = new Map(done.map((log, index) => [log.id, index]));
    const undone = sets.filter((set) => set.completedAt === null);
    const withDone = new Set(sets.filter((set) => set.completedAt !== null).map((set) => set.workoutExerciseId));
    const ordered = entries
      .filter((entry) => withDone.has(entry.id))
      .sort((a, b) => order.get(a.workoutLogId)! - order.get(b.workoutLogId)! || a.position - b.position);
    const empty = entries.filter((entry) => !withDone.has(entry.id));
    const linked = await database
      .get<WatchSessionModel>('watch_sessions')
      .query(Q.where('linked_workout_id', Q.oneOf(sources.map((log) => log.id))))
      .fetch();
    await database.write(async () => {
      for (const [position, entry] of ordered.entries()) {
        await entry.update((record) => {
          record.workoutLogId = target.id;
          record.position = position;
          touch(record);
        });
      }
      for (const set of undone) await tombstone(set);
      for (const entry of empty) await tombstone(entry);
      for (const session of linked) {
        await session.update((record) => {
          record.linkedWorkoutId = target.id;
          record.syncKey = newId();
          record.pendingSync = true;
          record.updatedAt = new Date();
        });
      }
      await target.update((record) => {
        if (starts.length > 0) {
          const start = Math.min(...starts);
          record.startedAt = new Date(start);
          record.endedAt = new Date(start + done.reduce((sum, log) => sum + lengthOf(log), 0));
        }
        const efforts = done.flatMap((log) => (log.perceivedEffort !== null ? [log.perceivedEffort] : []));
        record.perceivedEffort = efforts.length > 0 ? Math.max(...efforts) : null;
        const soreness = done.flatMap((log) => (log.soreness !== null ? [log.soreness] : []));
        record.soreness = soreness.length > 0 ? Math.max(...soreness) : null;
        record.sorenessNote = done.map((log) => log.sorenessNote).find(Boolean) ?? null;
        const notes = done.map((log) => log.note).filter(Boolean);
        record.note = notes.length > 0 ? notes.join(' · ').slice(0, 2_000) : null;
        // What the watch and the coach read: the session that really counted.
        record.avgHeartRate = longest.avgHeartRate;
        record.maxHeartRate = longest.maxHeartRate;
        record.coachReview = longest.coachReview;
        touch(record);
      });
      for (const source of sources) await tombstone(source);
    });
    merged += sources.length;
  }
  if (merged > 0) afterWrite();
  return merged;
}

export async function finishWorkout(
  workoutId: string,
  input: { endedAt?: Date; note?: string | null; perceivedEffort?: number | null },
): Promise<void> {
  assertText('note', input.note, 2_000);
  assertNumber('perceivedEffort', input.perceivedEffort, 1, 10, true);
  const log = await findAlive<WorkoutLogModel & TrainingSyncRecord>('workout_logs', workoutId);
  const endedAt = input.endedAt ?? new Date();
  if (log.startedAt && endedAt.getTime() < log.startedAt.getTime()) {
    throw new InvalidTrainingInputError('endedAt');
  }
  await database.write(async () => {
    await log.update((r) => {
      r.endedAt = endedAt;
      if (input.note !== undefined) {
        r.note = input.note;
      }
      if (input.perceivedEffort !== undefined) {
        r.perceivedEffort = input.perceivedEffort;
      }
      touch(r);
    });
  });
  afterWrite();
  // Story 31.1: the session's XP, at once (the recap shows it).
  void syncXp();
}

export async function createExercise(input: {
  name: string;
  trackingType: ExerciseTrackingType;
  restSeconds?: number | null;
}): Promise<string> {
  const name = cleanName('name', input.name);
  assertNumber('restSeconds', input.restSeconds, 0, 3_600, true);
  const nameKey = toNameKey(name);
  const clash = await database.get<ExerciseModel>('exercises').query(Q.where('name_key', nameKey), alive).fetchCount();
  if (clash > 0) {
    throw new DuplicateExerciseError();
  }
  const id = newId();
  await database.write(async () => {
    await database.get<ExerciseModel>('exercises').create((record) => {
      record._raw.id = id;
      record.name = name;
      record.nameKey = nameKey;
      record.trackingType = input.trackingType;
      record.restSeconds = input.restSeconds ?? null;
      record.isSeeded = false;
      record.archivedAt = null;
      initSync(record as ExerciseModel & TrainingSyncRecord);
    });
  });
  afterWrite();
  return id;
}

// Story 12.5: rename a session / edit its note and effort from its screen.
export async function updateWorkoutInfo(
  workoutId: string,
  input: {
    name?: string;
    note?: string | null;
    perceivedEffort?: number | null;
    soreness?: number | null;
    sorenessNote?: string | null;
    // Mel, 2026-10-12: moved to another day (the assistant).
    date?: string;
  },
): Promise<void> {
  if (input.date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new Error('date must be YYYY-MM-DD');
  }
  const name = input.name !== undefined ? cleanName('name', input.name) : undefined;
  assertText('note', input.note, 2_000);
  assertNumber('perceivedEffort', input.perceivedEffort, 1, 10, true);
  assertNumber('soreness', input.soreness, 0, 3, true);
  assertText('sorenessNote', input.sorenessNote, 200);
  await database.write(async () => {
    const log = await findAlive<WorkoutLogModel & TrainingSyncRecord>('workout_logs', workoutId);
    await log.update((r) => {
      if (input.soreness !== undefined) {
        r.soreness = input.soreness;
      }
      if (input.sorenessNote !== undefined) {
        r.sorenessNote = input.sorenessNote?.trim() ? input.sorenessNote.trim() : null;
      }
      if (name !== undefined) {
        r.name = name;
      }
      if (input.note !== undefined) {
        r.note = input.note?.trim() ? input.note.trim() : null;
      }
      if (input.perceivedEffort !== undefined) {
        r.perceivedEffort = input.perceivedEffort;
      }
      if (input.date !== undefined) {
        r.date = input.date;
      }
      touch(r);
    });
  });
  afterWrite();
}

// Date and times of a session, from its screen — also how a session done
// earlier is entered afterwards (both times set = finished).
export async function updateWorkoutTimes(
  workoutId: string,
  input: { date: string; startedAt: Date | null; endedAt: Date | null },
): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new InvalidTrainingInputError('date');
  }
  if (input.endedAt && (!input.startedAt || input.endedAt.getTime() < input.startedAt.getTime())) {
    throw new InvalidTrainingInputError('endedAt');
  }
  await database.write(async () => {
    const log = await findAlive<WorkoutLogModel & TrainingSyncRecord>('workout_logs', workoutId);
    await log.update((r) => {
      r.date = input.date;
      r.startedAt = input.startedAt;
      r.endedAt = input.endedAt;
      touch(r);
    });
  });
  afterWrite();
}

// Mel, 2026-11-30 — a pause over: the session's start moved forward by it
// (never past now), so its duration leaves the pause out.
export async function shiftWorkoutStart(workoutId: string, ms: number): Promise<void> {
  if (!(ms > 0)) return;
  await database.write(async () => {
    const log = await findAlive<WorkoutLogModel & TrainingSyncRecord>('workout_logs', workoutId);
    if (log.startedAt === null || log.endedAt !== null) return;
    await log.update((r) => {
      r.startedAt = new Date(Math.min(Date.now(), log.startedAt!.getTime() + ms));
      touch(r);
    });
  });
  afterWrite();
}

// "Commencer" on the session screen: the session clock starts now.
export async function startWorkout(workoutId: string): Promise<void> {
  await database.write(async () => {
    const log = await findAlive<WorkoutLogModel & TrainingSyncRecord>('workout_logs', workoutId);
    if (log.startedAt !== null) {
      return;
    }
    await log.update((r) => {
      r.startedAt = new Date();
      touch(r);
    });
  });
  afterWrite();
}

// Story 12.5 (DL-UX-16): the rest timer duration, set from an exercise's ⋯
// menu during a session and remembered on the exercise.
export async function setExerciseRest(exerciseId: string, restSeconds: number | null): Promise<void> {
  assertNumber('restSeconds', restSeconds, 0, 3_600, true);
  await database.write(async () => {
    const exercise = await findAlive<ExerciseModel & TrainingSyncRecord>('exercises', exerciseId);
    await exercise.update((r) => {
      r.restSeconds = restSeconds;
      touch(r);
    });
  });
  afterWrite();
}

// Mel, 2026-10-06 — the muscles an exercise works (the AI's pick, or Mel's).
export async function setExerciseMuscles(exerciseId: string, muscles: ExerciseMuscles | null): Promise<void> {
  await database.write(async () => {
    const exercise = await findAlive<ExerciseModel & TrainingSyncRecord>('exercises', exerciseId);
    await exercise.update((r) => {
      r.muscles = muscles;
      touch(r);
    });
  });
  afterWrite();
}

// Mel, 2026-10-23 — « expliquer au coach »: kept for the next reviews, and
// the proposal it answers set aside (the coach will judge again with it).
// Mel, 2026-10-24 — dismissCoach: false for a filmed set's analysis, which
// explains nothing the coach proposed.
export async function addExerciseCoachNote(
  exerciseId: string,
  note: ExerciseCoachNote,
  { dismissCoach = true }: { dismissCoach?: boolean } = {},
): Promise<void> {
  await database.write(async () => {
    const exercise = await findAlive<ExerciseModel & TrainingSyncRecord>('exercises', exerciseId);
    await exercise.update((r) => {
      r.coachNotes = [...(r.coachNotes ?? []), note].slice(-COACH_NOTES_MAX);
      if (dismissCoach && r.coach && !r.coach.dismissed) r.coach = { ...r.coach, dismissed: true };
      touch(r);
    });
  });
  afterWrite();
}

export async function removeExerciseCoachNote(exerciseId: string, at: string): Promise<void> {
  await database.write(async () => {
    const exercise = await findAlive<ExerciseModel & TrainingSyncRecord>('exercises', exerciseId);
    await exercise.update((r) => {
      r.coachNotes = (r.coachNotes ?? []).filter((note) => note.at !== at);
      touch(r);
    });
  });
  afterWrite();
}

// The AI coach's word on an exercise, or Mel setting it aside.
export async function setExerciseCoach(exerciseId: string, coach: ExerciseCoach | null): Promise<void> {
  await database.write(async () => {
    const exercise = await findAlive<ExerciseModel & TrainingSyncRecord>('exercises', exerciseId);
    await exercise.update((r) => {
      r.coach = coach;
      touch(r);
    });
  });
  afterWrite();
}

// The AI coach's reading of a finished session.
export async function setWorkoutCoachReview(workoutId: string, review: WorkoutCoachReview | null): Promise<void> {
  await database.write(async () => {
    const log = await findAlive<WorkoutLogModel & TrainingSyncRecord>('workout_logs', workoutId);
    await log.update((r) => {
      r.coachReview = review;
      touch(r);
    });
  });
  afterWrite();
}

// Story 15.6: the exercise catalog managed on the phone (rename, tracking
// type, rest, archive / unarchive). Offline like the rest of
// training; synced as an 'exercise' update.
export async function updateExercise(
  exerciseId: string,
  input: {
    name?: string;
    trackingType?: ExerciseTrackingType;
    restSeconds?: number | null;
    archived?: boolean;
  },
): Promise<void> {
  const name = input.name === undefined ? undefined : cleanName('name', input.name);
  assertNumber('restSeconds', input.restSeconds, 0, 3_600, true);
  if (name !== undefined) {
    const nameKey = toNameKey(name);
    const clashes = await database
      .get<ExerciseModel>('exercises')
      .query(Q.where('name_key', nameKey), Q.where('id', Q.notEq(exerciseId)), alive)
      .fetchCount();
    if (clashes > 0) {
      throw new DuplicateExerciseError();
    }
  }
  await database.write(async () => {
    const exercise = await findAlive<ExerciseModel & TrainingSyncRecord>('exercises', exerciseId);
    await exercise.update((r) => {
      if (name !== undefined) {
        r.name = name;
        r.nameKey = toNameKey(name);
      }
      if (input.trackingType !== undefined) r.trackingType = input.trackingType;
      if (input.restSeconds !== undefined) r.restSeconds = input.restSeconds;
      if (input.archived !== undefined) r.archivedAt = input.archived ? (r.archivedAt ?? new Date()) : null;
      touch(r);
    });
  });
  afterWrite();
}

// Mel, 2026-09-29: values typed in the wrong field (seconds as reps) move to
// the other one in every session of the exercise; a set already holding a
// value there is left as it is. Moving the type's own field changes the
// type (reps → time: a hold). Returns how many sets moved.
export async function moveSetValues(
  exerciseId: string,
  from: 'reps' | 'durationSec',
  to: 'reps' | 'durationSec',
): Promise<number> {
  let moved = 0;
  await database.write(async () => {
    const exercise = await findAlive<ExerciseModel & TrainingSyncRecord>('exercises', exerciseId);
    // Story 30.2: not skill work, where they are attempts and practice time.
    const entries = (
      await database
        .get<WorkoutExerciseModel>('workout_exercises')
        .query(Q.where('exercise_id', exerciseId), alive)
        .fetch()
    ).filter((entry) => sectionMode(entry.section) !== 'skill');
    const sets = entries.length
      ? await database
          .get<WorkoutSetModel & TrainingSyncRecord>('workout_sets')
          .query(Q.where('workout_exercise_id', Q.oneOf(entries.map((entry) => entry.id))), alive)
          .fetch()
      : [];
    for (const set of sets) {
      if (set[from] === null || set[to] !== null) continue;
      await set.update((r) => {
        r[to] = r[from];
        r[from] = null;
        touch(r);
      });
      moved += 1;
    }
    const ownField = ['WEIGHT_REPS', 'BODYWEIGHT_REPS'].includes(exercise.trackingType) ? 'reps' : 'durationSec';
    if (moved > 0 && from === ownField) {
      const loaded = sets.some((set) => (set.weightKg ?? 0) > 0);
      await exercise.update((r) => {
        r.trackingType = (
          to === 'durationSec' ? 'DURATION' : loaded ? 'WEIGHT_REPS' : 'BODYWEIGHT_REPS'
        ) as ExerciseTrackingType;
        touch(r);
      });
    }
  });
  afterWrite();
  return moved;
}

// Empties one field in this session's sets of the exercise (a field added
// by mistake); a completed set left without any value keeps it.
export async function clearSetValues(workoutExerciseId: string, metric: Metric): Promise<void> {
  await database.write(async () => {
    const sets = await database
      .get<WorkoutSetModel & TrainingSyncRecord>('workout_sets')
      .query(Q.where('workout_exercise_id', workoutExerciseId), alive)
      .fetch();
    for (const set of sets) {
      if (set[metric] === null) continue;
      const rest = VALUE_METRICS.some((other) => other !== metric && set[other] !== null);
      if (set.completedAt !== null && !rest) continue;
      await set.update((r) => {
        r[metric] = null;
        touch(r);
      });
    }
  });
  afterWrite();
}

// Mel, 2026-10-23 — a set's variant (« Tempo 3-2-1 », « 1½ »); null: normal.
export async function setSetVariant(setId: string, variant: string | null): Promise<void> {
  const name = variant?.trim().normalize('NFC') || null;
  if (name !== null && name.length > 40) throw new InvalidTrainingInputError('variant');
  await database.write(async () => {
    const record = await findAlive<WorkoutSetModel & TrainingSyncRecord>('workout_sets', setId);
    await record.update((r) => {
      r.variant = name;
      touch(r);
    });
  });
  afterWrite();
}

// The variants of an entry's sets cleared (the « Variante » field removed).
export async function clearSetVariants(workoutExerciseId: string): Promise<void> {
  await database.write(async () => {
    const sets = await database
      .get<WorkoutSetModel & TrainingSyncRecord>('workout_sets')
      .query(Q.where('workout_exercise_id', workoutExerciseId), alive)
      .fetch();
    for (const set of sets) {
      if (set.variant === null) continue;
      await set.update((r) => {
        r.variant = null;
        touch(r);
      });
    }
  });
  afterWrite();
}

// Exercise ids by most recent use (for the picker's "recent" section) —
// sessions up to today, not the current one nor planned future ones.
// Mel, 2026-10-06 — how many session entries use each exercise (the catalog
// sweep never archives one that has any).
export async function exerciseUseCounts(): Promise<Map<string, number>> {
  const entries = await database.get<WorkoutExerciseModel>('workout_exercises').query(alive).fetch();
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.exerciseId, (counts.get(entry.exerciseId) ?? 0) + 1);
  return counts;
}

export async function listRecentExerciseIds(
  limit: number,
  { excludeWorkoutId, today }: { excludeWorkoutId: string; today: string },
): Promise<string[]> {
  const logs = await database
    .get<WorkoutLogModel>('workout_logs')
    .query(alive, Q.sortBy('date', Q.desc), Q.sortBy('created_at', Q.desc), Q.take(40))
    .fetch();
  const result: string[] = [];
  for (const log of logs) {
    if (log.id === excludeWorkoutId || log.date > today) {
      continue;
    }
    const entries = await database
      .get<WorkoutExerciseModel>('workout_exercises')
      .query(Q.where('workout_log_id', log.id), alive, Q.sortBy('position', Q.asc))
      .fetch();
    for (const entry of entries) {
      if (!result.includes(entry.exerciseId)) {
        result.push(entry.exerciseId);
        if (result.length >= limit) {
          return result;
        }
      }
    }
  }
  return result;
}

// ------------------------------------------------ Story 32.1: the exercise sheet

// Equipment, load unit, default sets/reps, favourite: a change of some fields,
// the others kept (`null` clears one).
export async function setExerciseSettings(exerciseId: string, patch: ExerciseSettings): Promise<void> {
  await database.write(async () => {
    const exercise = await findAlive<ExerciseModel & TrainingSyncRecord>('exercises', exerciseId);
    await exercise.update((r) => {
      r.settings = patchExerciseSettings(r.settings, patch);
      touch(r);
    });
  });
  afterWrite();
}

// The sets a new entry of this exercise starts with ([] when none were set).
export async function defaultSetsOf(exerciseId: string): Promise<Array<{ reps?: number }>> {
  const [record] = await database.get<ExerciseModel>('exercises').query(Q.where('id', exerciseId), alive).fetch();
  return record ? defaultSetsFor(record.settings, record.trackingType) : [];
}

// A copy under a free name: type, rest, muscles and settings kept; the coach's
// words, notes and photo are not (they belong to the original).
export async function duplicateExercise(exerciseId: string, copyWord: string): Promise<string> {
  const source = await findAlive<ExerciseModel & TrainingSyncRecord>('exercises', exerciseId);
  const taken = new Set(
    (await database.get<ExerciseModel>('exercises').query(alive).fetch()).map((record) => record.nameKey),
  );
  const name = duplicateName(source.name, copyWord, (candidate) => taken.has(toNameKey(candidate)));
  const id = newId();
  await database.write(async () => {
    await database.get<ExerciseModel>('exercises').create((record) => {
      record._raw.id = id;
      record.name = name;
      record.nameKey = toNameKey(name);
      record.trackingType = source.trackingType;
      record.restSeconds = source.restSeconds;
      record.isSeeded = false;
      record.archivedAt = null;
      record.muscles = source.muscles;
      record.settings = source.settings;
      initSync(record as ExerciseModel & TrainingSyncRecord);
    });
  });
  afterWrite();
  return id;
}

// Sessions not finished yet (no end), newest first: where an exercise can be
// added. Only recent ones (yesterday or later), plus the one in progress: an
// old session left open by mistake is not offered.
export async function listOpenWorkouts(): Promise<Array<{ id: string; name: string; date: string }>> {
  const day = new Date();
  day.setDate(day.getDate() - 1);
  const yesterday = localDayKey(day);
  const logs = await database
    .get<WorkoutLogModel>('workout_logs')
    .query(alive, Q.where('ended_at', null), Q.sortBy('date', Q.desc), Q.sortBy('created_at', Q.desc), Q.take(50))
    .fetch();
  return logs
    .filter((log) => log.date >= yesterday || log.startedAt !== null)
    .slice(0, 20)
    .map((log) => ({ id: log.id, name: log.name, date: log.date }));
}

// What a new set takes from another. Story 30.2: in skill work the practice
// time alone — a hold or attempts are what happens, not a target.
export function copySetValues(set: WorkoutSet, mode: SectionMode): SetValues {
  if (mode === 'skill') return { durationSec: set.durationSec };
  return {
    reps: set.reps,
    weightKg: set.weightKg,
    durationSec: set.durationSec,
    distanceM: set.distanceM,
    elevationM: set.elevationM,
  };
}

// Adds the exercise to a session (in a section, or into a superset) with its
// starting sets: ONE rule — last time's first set; else the sets set on the
// exercise's sheet (standard sections only); else one empty set.
// Returns the entry's id.
export async function addExerciseWithDefaults(
  workoutId: string,
  exerciseId: string,
  where: { section?: string | null; supersetId?: string | null } = {},
): Promise<string> {
  const entryId = where.supersetId
    ? await addExerciseToSuperset(workoutId, exerciseId, where.supersetId)
    : await addExercise(workoutId, exerciseId, where.section ?? null);
  const entry = await findAlive<WorkoutExerciseModel & TrainingSyncRecord>('workout_exercises', entryId);
  const mode = sectionMode(entry.section);
  const [previousFirst] = await previousPerformance(exerciseId, workoutId, mode);
  const preset = previousFirst || mode !== 'standard' ? [] : await defaultSetsOf(exerciseId);
  if (previousFirst) {
    await upsertSet({ workoutExerciseId: entryId }, copySetValues(previousFirst, mode));
  } else if (preset.length > 0) {
    for (const values of preset) await upsertSet({ workoutExerciseId: entryId }, values);
  } else {
    await upsertSet({ workoutExerciseId: entryId }, {});
  }
  return entryId;
}

// Swaps `fromId` for a variant (same tracking type) in the sessions not finished
// yet, where it has no completed set. Returns how many entries changed.
export async function swapExerciseInOpenSessions(fromId: string, toId: string): Promise<number> {
  const from = await findAlive<ExerciseModel & TrainingSyncRecord>('exercises', fromId);
  const to = await findAlive<ExerciseModel & TrainingSyncRecord>('exercises', toId);
  if (from.id === to.id || from.trackingType !== to.trackingType) {
    throw new InvalidTrainingInputError('exercise');
  }
  const open = await database.get<WorkoutLogModel>('workout_logs').query(alive, Q.where('ended_at', null)).fetch();
  if (open.length === 0) return 0;
  const entries = await database
    .get<WorkoutExerciseModel>('workout_exercises')
    .query(Q.where('exercise_id', fromId), Q.where('workout_log_id', Q.oneOf(open.map((log) => log.id))), alive)
    .fetch();
  let changed = 0;
  await database.write(async () => {
    for (const entry of entries) {
      // The variant is already in that session and section: swapping would double it.
      const already = await database
        .get<WorkoutExerciseModel>('workout_exercises')
        .query(Q.where('workout_log_id', entry.workoutLogId), Q.where('exercise_id', toId), alive)
        .fetch();
      if (already.some((other) => (other.section ?? null) === (entry.section ?? null))) continue;
      const done = await database
        .get<WorkoutSetModel>('workout_sets')
        .query(Q.where('workout_exercise_id', entry.id), Q.where('completed_at', Q.notEq(null)), alive)
        .fetchCount();
      if (done > 0) continue;
      await (entry as WorkoutExerciseModel & TrainingSyncRecord).update((r) => {
        r.exerciseId = toId;
        touch(r);
      });
      // The sets left were pre-filled for the old exercise: empty them.
      const pending = await database
        .get<WorkoutSetModel>('workout_sets')
        .query(Q.where('workout_exercise_id', entry.id), alive)
        .fetch();
      for (const set of pending) {
        await (set as WorkoutSetModel & TrainingSyncRecord).update((r) => {
          for (const metric of METRICS) r[metric] = null;
          touch(r);
        });
      }
      changed += 1;
    }
  });
  if (changed > 0) afterWrite();
  return changed;
}
