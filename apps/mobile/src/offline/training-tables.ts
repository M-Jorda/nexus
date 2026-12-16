import type { ColumnSchema } from '@nozbe/watermelondb/Schema';

// Epic 12 (Story 12.3) training tables. Shared by schema.ts (current shape)
// and migrations.ts (the v5 createTable step) so the two can't drift: a
// tableSchema and a createTable step take the same { name, columns } spec.
// Timestamps are epoch-ms numbers, WatermelonDB's `@date` convention.
const syncColumns: ColumnSchema[] = [
  { name: 'pending_sync', type: 'boolean', isIndexed: true },
  { name: 'sync_key', type: 'string' },
  { name: 'deleted', type: 'boolean' },
  { name: 'created_at', type: 'number' },
  { name: 'updated_at', type: 'number' },
];

// FROZEN: this is the v5 migration's table spec as shipped. A future column
// must be added by a new migration step (addColumns) AND to schema.ts's
// current shape — never by editing this array, or already-migrated installs
// and fresh ones would diverge.
export const TRAINING_TABLES_V5: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'exercises',
    columns: [
      { name: 'name', type: 'string' },
      { name: 'name_key', type: 'string', isIndexed: true },
      { name: 'tracking_type', type: 'string' },
      { name: 'rest_seconds', type: 'number', isOptional: true },
      { name: 'is_seeded', type: 'boolean' },
      { name: 'archived_at', type: 'number', isOptional: true },
      ...syncColumns,
    ],
  },
  {
    name: 'workout_logs',
    columns: [
      { name: 'date', type: 'string', isIndexed: true },
      { name: 'name', type: 'string' },
      { name: 'started_at', type: 'number', isOptional: true },
      { name: 'ended_at', type: 'number', isOptional: true },
      { name: 'note', type: 'string', isOptional: true },
      { name: 'perceived_effort', type: 'number', isOptional: true },
      ...syncColumns,
    ],
  },
  {
    name: 'workout_exercises',
    columns: [
      { name: 'workout_log_id', type: 'string', isIndexed: true },
      { name: 'exercise_id', type: 'string', isIndexed: true },
      { name: 'position', type: 'number' },
      { name: 'note', type: 'string', isOptional: true },
      ...syncColumns,
    ],
  },
  {
    name: 'workout_sets',
    columns: [
      { name: 'workout_exercise_id', type: 'string', isIndexed: true },
      { name: 'position', type: 'number' },
      { name: 'reps', type: 'number', isOptional: true },
      { name: 'weight_kg', type: 'number', isOptional: true },
      { name: 'duration_sec', type: 'number', isOptional: true },
      { name: 'distance_m', type: 'number', isOptional: true },
      { name: 'elevation_m', type: 'number', isOptional: true },
      { name: 'rpe', type: 'number', isOptional: true },
      { name: 'completed_at', type: 'number', isOptional: true },
      ...syncColumns,
    ],
  },
];

// v6: soreness felt the day after (0–3) and where. Kept apart so the v5
// migration still creates exactly the v5 shape; ./migrations.ts adds these.
export const TRAINING_COLUMNS_V6: Record<string, ColumnSchema[]> = {
  workout_logs: [
    { name: 'soreness', type: 'number', isOptional: true },
    { name: 'soreness_note', type: 'string', isOptional: true },
  ],
};

// v14 (Story 27.1): the watch's heart rate during a session (its calories).
export const TRAINING_COLUMNS_V14: Record<string, ColumnSchema[]> = {
  workout_logs: [
    { name: 'avg_heart_rate', type: 'number', isOptional: true },
    { name: 'max_heart_rate', type: 'number', isOptional: true },
  ],
};

// v23 (Mel, 2026-10-06): the muscles an exercise works and the AI coach's
// word on it; the coach's reading of a finished session. JSON strings.
export const TRAINING_COLUMNS_V23: Record<string, ColumnSchema[]> = {
  exercises: [
    { name: 'muscles_json', type: 'string', isOptional: true },
    { name: 'coach_json', type: 'string', isOptional: true },
  ],
  workout_logs: [{ name: 'coach_review_json', type: 'string', isOptional: true }],
};

// v24 (Mel, 2026-10-06): supersets — entries sharing a superset_id, each
// with its own rest inside it.
export const TRAINING_COLUMNS_V24: Record<string, ColumnSchema[]> = {
  workout_exercises: [
    { name: 'superset_id', type: 'string', isOptional: true },
    { name: 'rest_seconds', type: 'number', isOptional: true },
  ],
};

// Current shape of the training tables (what ./schema.ts declares).
export function trainingTablesCurrent(): Array<{ name: string; columns: ColumnSchema[] }> {
  return TRAINING_TABLES_V5.map((table) => ({
    name: table.name,
    columns: [
      ...table.columns,
      ...(TRAINING_COLUMNS_V6[table.name] ?? []),
      ...(TRAINING_COLUMNS_V14[table.name] ?? []),
      ...(TRAINING_COLUMNS_V23[table.name] ?? []),
      ...(TRAINING_COLUMNS_V24[table.name] ?? []),
      ...(TRAINING_COLUMNS_V30[table.name] ?? []),
      ...(TRAINING_COLUMNS_V33[table.name] ?? []),
      ...(TRAINING_COLUMNS_V39[table.name] ?? []),
    ],
  }));
}

// v30 (Mel, 2026-10-23): what Mel explained to the coach about an exercise,
// and a set's variant (« Tempo 3-2-1 », « 1½ »; null: normal).
export const TRAINING_COLUMNS_V30: Record<string, ColumnSchema[]> = {
  exercises: [{ name: 'coach_notes_json', type: 'string', isOptional: true }],
  workout_sets: [{ name: 'variant', type: 'string', isOptional: true }],
};

// v33 (Story 30.2): the part of a session an exercise belongs to (null: the
// main one), and a skill's best hold.
export const TRAINING_COLUMNS_V33: Record<string, ColumnSchema[]> = {
  workout_exercises: [{ name: 'section', type: 'string', isOptional: true }],
  workout_sets: [{ name: 'hold_sec', type: 'number', isOptional: true }],
};

// v39 (Story 32.1): an exercise's equipment, load unit, default sets/reps and favourite.
export const TRAINING_COLUMNS_V39: Record<string, ColumnSchema[]> = {
  exercises: [{ name: 'settings_json', type: 'string', isOptional: true }],
};
