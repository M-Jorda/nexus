import { appSchema, tableSchema, type ColumnSchema } from '@nozbe/watermelondb';
import { trainingTablesCurrent } from './training-tables';
import {
  CARD_COLUMNS_V11,
  HABIT_LOG_COLUMNS_V8,
  LOCAL_TABLES_V10,
  LOCAL_TABLES_V11,
  LOCAL_TABLES_V12,
  LOCAL_TABLES_V8,
  FAVORITE_FOOD_COLUMNS_V31,
  LOCAL_TABLES_V9,
  LEGACY_COLUMNS_V13,
  LOCAL_TABLES_V14,
  LOCAL_TABLES_V15,
  LOCAL_TABLES_V18,
  DAILY_ACTIVITY_COLUMNS_V18,
  LOCAL_TABLES_V19,
  LOCAL_TABLES_V20,
  LOCAL_TABLES_V21,
  LOCAL_TABLES_V25,
  LOCAL_TABLES_V34,
  LOCAL_TABLES_V35,
  LOCAL_TABLES_V37,
  LOCAL_TABLES_V38,
  XP_EVENT_COLUMNS_V36,
  NOTE_COLUMNS_V21,
  NOTE_COLUMNS_V26,
  NOTE_COLUMNS_V28,
  NOTE_COLUMNS_V29,
  COLUMNS_V27,
  MEAL_COLUMNS_V22,
  MEAL_COLUMNS_V32,
  WEIGHT_LOG_COLUMNS_V19,
  NOTE_COLUMNS_V16,
  LESSON_READ_COLUMNS_V17,
} from './local-tables';

// Story 10.1 AC1: one table per offline-capable entity. Columns mirror the
// API contract (packages/types/src/entities.ts) closely enough to round-trip
// through POST /api/v1/sync's `payload` field without translation; array
// fields (tags/emotions/symbols) are stored as JSON strings — WatermelonDB's
// SQLite adapter has no native array column type.
//
// `pending_sync` (AC2's exact wording) is a plain boolean column we manage
// ourselves via the normal public Model API, not WatermelonDB's internal
// `_status`/`syncStatus` machinery — that machinery exists to support the
// library's own `synchronize()` pull/push protocol, which this app's custom
// POST /api/v1/sync contract (idempotencyKey, last-write-wins) doesn't use.
// Mel, 2026-09-27 — the calendar's rules on an event (v7), all optional so
// the rows already on the phone read as plain events (EventModel's getters).
// A table's v27 columns (Cap), after its frozen ones.
const withV27 = <T extends { name: string; columns: ColumnSchema[] }>(table: T): T =>
  COLUMNS_V27[table.name] ? { ...table, columns: [...table.columns, ...COLUMNS_V27[table.name]!] } : table;

export const EVENT_CALENDAR_COLUMNS: ColumnSchema[] = [
  { name: 'kind', type: 'string', isOptional: true },
  { name: 'end_date', type: 'string', isOptional: true },
  { name: 'recurrence', type: 'string', isOptional: true },
  // JSON array of ISO weekdays.
  { name: 'recurrence_days', type: 'string', isOptional: true },
  { name: 'recurrence_until', type: 'string', isOptional: true },
  { name: 'priority', type: 'number', isOptional: true },
  { name: 'auto_rule', type: 'string', isOptional: true },
  { name: 'remind_days_before', type: 'number', isOptional: true },
  { name: 'category_id', type: 'string', isOptional: true },
];

// v40 (Story 32.2): where an event happens.
export const EVENT_COLUMNS_V40: ColumnSchema[] = [{ name: 'place', type: 'string', isOptional: true }];

export const schema = appSchema({
  // v2 added `notes.audio_path`/`notes.pending_transcription` (Story 3.3);
  // v3 added the `people`/`mentions` tables (Story 11.4); v4 added
  // `weight_logs` (completing the weight-tracking feature's offline support,
  // matching the API's sync-service.ts::applyWeightLog which already
  // expected it); v5 replaced the never-used `exercise_sets` with the Epic 12
  // training tables (./training-tables.ts); v6 added `workout_logs.soreness`
  // and `soreness_note`; v7 the calendar's rules on `events` (Mel,
  // 2026-09-27); v8 the Epic 26 local-first tables (./local-tables.ts) and the
  // engine's columns on `habit_logs` — see ./migrations.ts. A `tableSchema` always describes the
  // *current* full shape; the migration is what upgrades an already-installed
  // app's existing SQLite file without losing its unsynced local rows.
  version: 40,
  tables: [
    tableSchema({
      name: 'notes',
      columns: [
        { name: 'content', type: 'string' },
        { name: 'tags_json', type: 'string' },
        { name: 'language', type: 'string', isOptional: true },
        { name: 'pending_sync', type: 'boolean', isIndexed: true },
        // Story 3.3: a note recorded offline as voice has no `content` yet —
        // `audio_path` points at the queued recording (Expo FileSystem,
        // saved to the document directory so it survives a force-close) and
        // `pending_transcription` marks it as awaiting a transcribe-audio
        // job rather than the normal tagger+embedding path once synced.
        { name: 'audio_path', type: 'string', isOptional: true },
        { name: 'pending_transcription', type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
        ...LEGACY_COLUMNS_V13.notes!,
        ...NOTE_COLUMNS_V16,
        ...NOTE_COLUMNS_V21,
        ...NOTE_COLUMNS_V26,
        ...NOTE_COLUMNS_V28,
        ...NOTE_COLUMNS_V29,
      ],
    }),
    tableSchema({
      name: 'dreams',
      columns: [
        { name: 'title', type: 'string', isOptional: true },
        { name: 'narrative', type: 'string' },
        { name: 'emotions_json', type: 'string' },
        { name: 'symbols_json', type: 'string' },
        { name: 'clarity_rating', type: 'number', isOptional: true },
        { name: 'pending_sync', type: 'boolean', isIndexed: true },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
        ...LEGACY_COLUMNS_V13.dreams!,
      ],
    }),
    tableSchema({
      name: 'habit_logs',
      columns: [
        { name: 'habit_id', type: 'string', isIndexed: true },
        { name: 'date', type: 'string' },
        { name: 'completed', type: 'boolean' },
        { name: 'pending_sync', type: 'boolean', isIndexed: true },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
        ...HABIT_LOG_COLUMNS_V8,
      ],
    }),
    tableSchema({
      name: 'meal_entries',
      columns: [
        { name: 'date', type: 'string' },
        { name: 'meal_type', type: 'string' },
        { name: 'food', type: 'string' },
        { name: 'calories', type: 'number' },
        { name: 'protein', type: 'number' },
        { name: 'carbs', type: 'number' },
        { name: 'fat', type: 'number' },
        { name: 'quantity', type: 'number' },
        { name: 'unit', type: 'string' },
        { name: 'pending_sync', type: 'boolean', isIndexed: true },
        { name: 'created_at', type: 'number' },
        ...LEGACY_COLUMNS_V13.meal_entries!,
        ...MEAL_COLUMNS_V22,
        ...MEAL_COLUMNS_V32,
      ],
    }),
    tableSchema({
      name: 'events',
      columns: [
        { name: 'title', type: 'string' },
        { name: 'date', type: 'string' },
        { name: 'start_time', type: 'string', isOptional: true },
        { name: 'end_time', type: 'string', isOptional: true },
        { name: 'description', type: 'string', isOptional: true },
        { name: 'all_day', type: 'boolean' },
        { name: 'pending_sync', type: 'boolean', isIndexed: true },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
        ...EVENT_CALENDAR_COLUMNS,
        ...EVENT_COLUMNS_V40,
        ...LEGACY_COLUMNS_V13.events!,
      ],
    }),
    tableSchema({
      name: 'people',
      columns: [
        { name: 'name', type: 'string' },
        { name: 'photo_url', type: 'string', isOptional: true },
        { name: 'relation_type', type: 'string', isOptional: true },
        { name: 'note', type: 'string', isOptional: true },
        { name: 'links_json', type: 'string' },
        { name: 'pending_sync', type: 'boolean', isIndexed: true },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
        ...LEGACY_COLUMNS_V13.people!,
      ],
    }),
    tableSchema({
      name: 'mentions',
      columns: [
        { name: 'person_id', type: 'string', isIndexed: true },
        { name: 'entry_type', type: 'string' },
        { name: 'entry_id', type: 'string' },
        { name: 'pending_sync', type: 'boolean', isIndexed: true },
        { name: 'created_at', type: 'number' },
        ...LEGACY_COLUMNS_V13.mentions!,
      ],
    }),
    tableSchema({
      name: 'weight_logs',
      columns: [
        { name: 'date', type: 'string' },
        { name: 'weight_kg', type: 'number' },
        { name: 'pending_sync', type: 'boolean', isIndexed: true },
        { name: 'created_at', type: 'number' },
        ...LEGACY_COLUMNS_V13.weight_logs!,
        ...WEIGHT_LOG_COLUMNS_V19,
      ],
    }),
    ...trainingTablesCurrent().map((table) => tableSchema(table)),
    // v8 (Epic 26, local-first): habits, calendar domains, task completions.
    ...LOCAL_TABLES_V8.map((table) => tableSchema(withV27(table))),
    // v9 (Story 26.2): recipes, recipe drafts, favorite foods.
    ...LOCAL_TABLES_V9.map((table) =>
      tableSchema(
        table.name === 'favorite_foods'
          ? { ...table, columns: [...table.columns, ...FAVORITE_FOOD_COLUMNS_V31] }
          : table,
      ),
    ),
    // v10 (Story 26.3): the Mémoire — tasks, places, facts, cards.
    ...LOCAL_TABLES_V10.map((table) =>
      tableSchema(
        table.name === 'cards' ? { ...table, columns: [...table.columns, ...CARD_COLUMNS_V11] } : withV27(table),
      ),
    ),
    // v11 (Story 26.4): job applications and interviews, battles, examens, learnings.
    ...LOCAL_TABLES_V11.map((table) => tableSchema(withV27(table))),
    // v12 (Story 26.5): lessons read away from the PC.
    ...LOCAL_TABLES_V12.map((table) =>
      tableSchema({ ...table, columns: [...table.columns, ...LESSON_READ_COLUMNS_V17] }),
    ),
    // v14 (Story 27.1): the watch's days.
    ...LOCAL_TABLES_V14.map((table) =>
      tableSchema(
        table.name === 'daily_activities'
          ? { ...table, columns: [...table.columns, ...DAILY_ACTIVITY_COLUMNS_V18] }
          : table,
      ),
    ),
    ...LOCAL_TABLES_V18.map((table) => tableSchema(table)),
    // v19: progress photos.
    ...LOCAL_TABLES_V19.map((table) => tableSchema(table)),
    // v20: the evening's felt energy.
    ...LOCAL_TABLES_V20.map((table) => tableSchema(table)),
    // v21: Esprit's genres.
    ...LOCAL_TABLES_V21.map((table) => tableSchema(table)),
    // v25: the journal.
    ...LOCAL_TABLES_V25.map((table) => tableSchema(table)),
    // v34 (Story 30.4): my own photo of an exercise.
    ...LOCAL_TABLES_V34.map((table) => tableSchema(table)),
    // v35 (Story 31.1): the journey's ledger; v36 (Story 31.3) added the streak's bonus column.
    ...LOCAL_TABLES_V35.map((table) => tableSchema({ ...table, columns: [...table.columns, ...XP_EVENT_COLUMNS_V36] })),
    // v37 (Story 31.4): the week's accepted quest.
    ...LOCAL_TABLES_V37.map((table) => tableSchema(table)),
    // v38 (Story 31.5): the weekly chapters of the adventure.
    ...LOCAL_TABLES_V38.map((table) => tableSchema(table)),
    // v15 (Story 27.3): the Vide's keeps and the monthly retreats.
    ...LOCAL_TABLES_V15.map((table) => tableSchema(table)),
  ],
});
