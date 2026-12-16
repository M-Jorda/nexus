import { addColumns, createTable, schemaMigrations, unsafeExecuteSql } from '@nozbe/watermelondb/Schema/migrations';
import {
  TRAINING_COLUMNS_V14,
  TRAINING_COLUMNS_V23,
  TRAINING_COLUMNS_V24,
  TRAINING_COLUMNS_V30,
  TRAINING_COLUMNS_V33,
  TRAINING_COLUMNS_V39,
  TRAINING_COLUMNS_V6,
  TRAINING_TABLES_V5,
} from './training-tables';
import { EVENT_CALENDAR_COLUMNS, EVENT_COLUMNS_V40 } from './schema';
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

// Story 3.3: `notes` gained two columns after this app's first shipped
// schema (v1, Epic 10). Without this migration, WatermelonDB detects the
// version bump and — with no migration path found — resets the local
// database from scratch on an already-installed app, silently discarding
// any unsynced offline notes/dreams/habit logs/etc. still sitting in it.
export const migrations = schemaMigrations({
  migrations: [
    {
      toVersion: 2,
      steps: [
        addColumns({
          table: 'notes',
          columns: [
            { name: 'audio_path', type: 'string', isOptional: true },
            { name: 'pending_transcription', type: 'boolean' },
          ],
        }),
      ],
    },
    // Story 11.4: brand-new tables, not new columns on an existing one —
    // `createTable`, not `addColumns` (same "don't silently reset the local
    // DB" rationale as the v2 step above).
    {
      toVersion: 3,
      steps: [
        createTable({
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
          ],
        }),
        createTable({
          name: 'mentions',
          columns: [
            { name: 'person_id', type: 'string', isIndexed: true },
            { name: 'entry_type', type: 'string' },
            { name: 'entry_id', type: 'string' },
            { name: 'pending_sync', type: 'boolean', isIndexed: true },
            { name: 'created_at', type: 'number' },
          ],
        }),
      ],
    },
    // Completes the weight-tracking feature's offline support — the API side
    // (sync-service.ts::applyWeightLog, sync-schema.ts's 'weight_log'
    // entityType) already expected this table; only the mobile schema was
    // missing it.
    {
      toVersion: 4,
      steps: [
        createTable({
          name: 'weight_logs',
          columns: [
            { name: 'date', type: 'string' },
            { name: 'weight_kg', type: 'number' },
            { name: 'pending_sync', type: 'boolean', isIndexed: true },
            { name: 'created_at', type: 'number' },
          ],
        }),
      ],
    },
    // Story 12.3 (Epic 12): the set-by-set training tables replace
    // `exercise_sets`, which no UI ever wrote to (Story 10.6 left it
    // data-layer only) and whose server entity no longer exists. Dropping it
    // is the only destructive step, and it touches no other table.
    {
      toVersion: 5,
      steps: [
        ...TRAINING_TABLES_V5.map((table) => createTable(table)),
        unsafeExecuteSql('DROP TABLE IF EXISTS "exercise_sets";'),
      ],
    },
    // Soreness on a session (Mel, 2026-09-23): two optional columns.
    {
      toVersion: 6,
      steps: [addColumns({ table: 'workout_logs', columns: TRAINING_COLUMNS_V6.workout_logs! })],
    },
    // The calendar's rules on an event (Mel, 2026-09-27): nine optional
    // columns — existing rows stay plain events.
    {
      toVersion: 7,
      steps: [addColumns({ table: 'events', columns: EVENT_CALENDAR_COLUMNS })],
    },
    // Epic 26 (local-first, 2026-09-30): habits, calendar domains and task
    // completions on the phone; habit_logs joins their sync engine.
    {
      toVersion: 8,
      steps: [
        ...LOCAL_TABLES_V8.map((table) => createTable(table)),
        addColumns({ table: 'habit_logs', columns: HABIT_LOG_COLUMNS_V8 }),
      ],
    },
    // Story 26.2: recipes, the AI's recipe drafts and favorite foods.
    { toVersion: 9, steps: LOCAL_TABLES_V9.map((table) => createTable(table)) },
    // Story 26.3: the Mémoire (tasks, places, facts, cards).
    { toVersion: 10, steps: LOCAL_TABLES_V10.map((table) => createTable(table)) },
    // Story 26.4: job applications and interviews, battles, examens,
    // learnings; the application a card was met at.
    {
      toVersion: 11,
      steps: [
        ...LOCAL_TABLES_V11.map((table) => createTable(table)),
        addColumns({ table: 'cards', columns: CARD_COLUMNS_V11 }),
      ],
    },
    // Story 26.5: lessons read away from the PC (a queue).
    { toVersion: 12, steps: LOCAL_TABLES_V12.map((table) => createTable(table)) },
    // Story 26.6: the tables read from the PC first join the engine.
    {
      toVersion: 13,
      steps: Object.entries(LEGACY_COLUMNS_V13).map(([table, columns]) => addColumns({ table, columns })),
    },
    // Story 27.1: the watch's days and a session's heart rate.
    {
      toVersion: 14,
      steps: [
        ...LOCAL_TABLES_V14.map((table) => createTable(table)),
        addColumns({ table: 'workout_logs', columns: TRAINING_COLUMNS_V14.workout_logs! }),
      ],
    },
    // Story 27.3: the Vide's keeps and the monthly retreats.
    { toVersion: 15, steps: LOCAL_TABLES_V15.map((table) => createTable(table)) },
    // Story 28.1: when a note was sorted by the PC's AI.
    { toVersion: 16, steps: [addColumns({ table: 'notes', columns: NOTE_COLUMNS_V16 })] },
    // Mel, 2026-09-30: the evening tag and QCM score on a lesson read.
    { toVersion: 17, steps: [addColumns({ table: 'lesson_reads', columns: LESSON_READ_COLUMNS_V17 })] },
    // Mel, 2026-09-30: the rest of the watch's data, and its own workouts.
    {
      toVersion: 18,
      steps: [
        addColumns({ table: 'daily_activities', columns: DAILY_ACTIVITY_COLUMNS_V18 }),
        ...LOCAL_TABLES_V18.map((table) => createTable(table)),
      ],
    },
    // Mel, 2026-10-04: the waist with a weigh-in, and progress photos.
    {
      toVersion: 19,
      steps: [
        addColumns({ table: 'weight_logs', columns: WEIGHT_LOG_COLUMNS_V19 }),
        ...LOCAL_TABLES_V19.map((table) => createTable(table)),
      ],
    },
    // Mel, 2026-10-04: the evening's felt energy.
    { toVersion: 20, steps: LOCAL_TABLES_V20.map((table) => createTable(table)) },
    // Mel, 2026-10-05: a note's place in Esprit, and the genres.
    {
      toVersion: 21,
      steps: [
        addColumns({ table: 'notes', columns: NOTE_COLUMNS_V21 }),
        ...LOCAL_TABLES_V21.map((table) => createTable(table)),
      ],
    },
    // Mel, 2026-10-05: a meal estimated from a photo.
    { toVersion: 22, steps: [addColumns({ table: 'meal_entries', columns: MEAL_COLUMNS_V22 })] },
    // Mel, 2026-10-06: an exercise's muscles and AI coach, a session's review.
    {
      toVersion: 23,
      steps: [
        addColumns({ table: 'exercises', columns: TRAINING_COLUMNS_V23.exercises! }),
        addColumns({ table: 'workout_logs', columns: TRAINING_COLUMNS_V23.workout_logs! }),
      ],
    },
    {
      toVersion: 24,
      steps: [addColumns({ table: 'workout_exercises', columns: TRAINING_COLUMNS_V24.workout_exercises! })],
    },
    // Mel, 2026-10-06: the journal.
    { toVersion: 25, steps: LOCAL_TABLES_V25.map((table) => createTable(table)) },
    // Mel, 2026-10-10: an archived note.
    { toVersion: 26, steps: [addColumns({ table: 'notes', columns: NOTE_COLUMNS_V26 })] },
    // Mel, 2026-10-10 — Cap.
    {
      toVersion: 27,
      steps: Object.entries(COLUMNS_V27).map(([table, columns]) => addColumns({ table, columns })),
    },
    // Mel, 2026-10-12: a note sorted on the phone.
    { toVersion: 28, steps: [addColumns({ table: 'notes', columns: NOTE_COLUMNS_V28 })] },
    // Mel, 2026-10-17: the fiches.
    { toVersion: 29, steps: [addColumns({ table: 'notes', columns: NOTE_COLUMNS_V29 })] },
    // Mel, 2026-10-23: what Mel explained to the coach, a set's variant.
    {
      toVersion: 30,
      steps: Object.entries(TRAINING_COLUMNS_V30).map(([table, columns]) => addColumns({ table, columns })),
    },
    // Mel, 2026-11-12: a favorite product's own serving.
    { toVersion: 31, steps: [addColumns({ table: 'favorite_foods', columns: FAVORITE_FOOD_COLUMNS_V31 })] },
    // Mel, 2026-11-30: when a meal was eaten.
    { toVersion: 32, steps: [addColumns({ table: 'meal_entries', columns: MEAL_COLUMNS_V32 })] },
    // Story 30.2: session sections and a skill's best hold.
    {
      toVersion: 33,
      steps: Object.entries(TRAINING_COLUMNS_V33).map(([table, columns]) => addColumns({ table, columns })),
    },
    // Story 30.4: my own photo of an exercise.
    { toVersion: 34, steps: LOCAL_TABLES_V34.map((table) => createTable(table)) },
    // Story 31.1: the journey's ledger.
    { toVersion: 35, steps: LOCAL_TABLES_V35.map((table) => createTable(table)) },
    // Story 31.3: the streak's bonus frozen into each event.
    { toVersion: 36, steps: [addColumns({ table: 'xp_events', columns: XP_EVENT_COLUMNS_V36 })] },
    // Story 31.4: the week's accepted quest.
    { toVersion: 37, steps: LOCAL_TABLES_V37.map((table) => createTable(table)) },
    // Story 31.5: the weekly chapters of the adventure.
    { toVersion: 38, steps: LOCAL_TABLES_V38.map((table) => createTable(table)) },
    // Story 32.1: an exercise's settings.
    {
      toVersion: 39,
      steps: Object.entries(TRAINING_COLUMNS_V39).map(([table, columns]) => addColumns({ table, columns })),
    },
    // Story 32.2: where an event happens.
    { toVersion: 40, steps: [addColumns({ table: 'events', columns: EVENT_COLUMNS_V40 })] },
  ],
});
