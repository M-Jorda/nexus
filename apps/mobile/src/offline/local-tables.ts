import type { ColumnSchema } from '@nozbe/watermelondb/Schema';

// Epic 26 (local-first) tables, v8. Shared by schema.ts (current shape) and
// migrations.ts (the v8 steps) so the two can't drift. Same sync columns as
// the training tables: a fresh `sync_key` on each local change (the
// idempotency key) and a `deleted` tombstone — see local-sync.ts.
const syncColumns: ColumnSchema[] = [
  { name: 'pending_sync', type: 'boolean', isIndexed: true },
  { name: 'sync_key', type: 'string' },
  { name: 'deleted', type: 'boolean' },
  { name: 'created_at', type: 'number' },
  { name: 'updated_at', type: 'number' },
];

// FROZEN: the v8 migration's table specs as shipped. A later column goes in a
// new migration step (addColumns) AND in schema.ts's current shape.
export const LOCAL_TABLES_V8: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'habits',
    columns: [
      { name: 'name', type: 'string' },
      { name: 'icon', type: 'string' },
      { name: 'colour', type: 'string' },
      { name: 'frequency', type: 'string' },
      { name: 'archived', type: 'boolean' },
      { name: 'socle', type: 'boolean' },
      { name: 'socle_required', type: 'boolean' },
      { name: 'auto_rule', type: 'string', isOptional: true },
      { name: 'minimal', type: 'string', isOptional: true },
      ...syncColumns,
    ],
  },
  {
    name: 'event_categories',
    columns: [
      { name: 'name', type: 'string' },
      { name: 'color', type: 'string' },
      { name: 'position', type: 'number' },
      ...syncColumns,
    ],
  },
  {
    name: 'event_completions',
    columns: [
      { name: 'event_id', type: 'string', isIndexed: true },
      { name: 'date', type: 'string', isIndexed: true },
      ...syncColumns,
    ],
  },
];

// habit_logs (v1, create-only until now) joins the engine: its rows already
// on the phone get no key (the engine then sends their id, as before).
export const HABIT_LOG_COLUMNS_V8: ColumnSchema[] = [
  { name: 'sync_key', type: 'string', isOptional: true },
  { name: 'deleted', type: 'boolean', isOptional: true },
];

// FROZEN: the v9 migration (Story 26.2) — recipes (one document: their
// ingredients as JSON), the AI's recipe drafts, favorite foods.
export const LOCAL_TABLES_V9: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'recipes',
    columns: [
      { name: 'name', type: 'string' },
      { name: 'portions', type: 'number' },
      { name: 'favorite', type: 'boolean' },
      { name: 'last_used_at', type: 'number' },
      { name: 'ingredients_json', type: 'string' },
      ...syncColumns,
    ],
  },
  {
    name: 'recipe_drafts',
    columns: [
      { name: 'name', type: 'string' },
      { name: 'portions', type: 'number' },
      { name: 'ingredients_json', type: 'string' },
      { name: 'origin', type: 'string' },
      { name: 'source_note_id', type: 'string', isOptional: true },
      ...syncColumns,
    ],
  },
  {
    name: 'favorite_foods',
    columns: [
      { name: 'name', type: 'string', isIndexed: true },
      { name: 'calories', type: 'number' },
      { name: 'protein', type: 'number' },
      { name: 'carbs', type: 'number' },
      { name: 'fat', type: 'number' },
      { name: 'source', type: 'string', isOptional: true },
      ...syncColumns,
    ],
  },
];

// FROZEN: the v10 migration (Story 26.3) — the Mémoire: tasks, places, facts,
// knowledge cards.
export const LOCAL_TABLES_V10: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'tasks',
    columns: [
      { name: 'title', type: 'string' },
      { name: 'due_date', type: 'string', isOptional: true, isIndexed: true },
      { name: 'due_time', type: 'string', isOptional: true },
      { name: 'done_at', type: 'number', isOptional: true },
      { name: 'origin', type: 'string' },
      { name: 'source_note_id', type: 'string', isOptional: true },
      { name: 'battle_id', type: 'string', isOptional: true, isIndexed: true },
      ...syncColumns,
    ],
  },
  {
    name: 'places',
    columns: [
      { name: 'name', type: 'string' },
      { name: 'address', type: 'string', isOptional: true },
      { name: 'note', type: 'string', isOptional: true },
      { name: 'origin', type: 'string' },
      { name: 'source_note_id', type: 'string', isOptional: true },
      ...syncColumns,
    ],
  },
  {
    name: 'facts',
    columns: [
      { name: 'person_id', type: 'string', isOptional: true, isIndexed: true },
      { name: 'place_id', type: 'string', isOptional: true, isIndexed: true },
      { name: 'text', type: 'string' },
      { name: 'origin', type: 'string' },
      { name: 'source_note_id', type: 'string', isOptional: true },
      ...syncColumns,
    ],
  },
  {
    name: 'cards',
    columns: [
      { name: 'kind', type: 'string', isIndexed: true },
      { name: 'title', type: 'string' },
      { name: 'body', type: 'string' },
      { name: 'problem', type: 'string', isOptional: true },
      { name: 'fix', type: 'string', isOptional: true },
      { name: 'project', type: 'string', isOptional: true },
      { name: 'context', type: 'string', isOptional: true },
      { name: 'origin', type: 'string' },
      { name: 'source_note_id', type: 'string', isOptional: true },
      { name: 'habit_id', type: 'string', isOptional: true, isIndexed: true },
      { name: 'source', type: 'string', isOptional: true },
      { name: 'person_id', type: 'string', isOptional: true, isIndexed: true },
      ...syncColumns,
    ],
  },
];

// FROZEN: the v11 migration (Story 26.4) — job applications and their
// interviews, battles, evening examens, learnings to file.
export const LOCAL_TABLES_V11: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'job_applications',
    columns: [
      { name: 'company', type: 'string' },
      { name: 'role', type: 'string', isOptional: true },
      { name: 'status', type: 'string' },
      { name: 'applied_at', type: 'string', isOptional: true },
      { name: 'notes', type: 'string', isOptional: true },
      { name: 'origin', type: 'string' },
      { name: 'source_note_id', type: 'string', isOptional: true },
      ...syncColumns,
    ],
  },
  {
    name: 'job_interviews',
    columns: [
      { name: 'application_id', type: 'string', isIndexed: true },
      { name: 'date', type: 'string', isOptional: true },
      { name: 'notes', type: 'string', isOptional: true },
      { name: 'source_note_id', type: 'string', isOptional: true },
      ...syncColumns,
    ],
  },
  {
    name: 'battles',
    columns: [
      { name: 'title', type: 'string' },
      { name: 'deadline', type: 'string' },
      { name: 'status', type: 'string', isIndexed: true },
      { name: 'finished_at', type: 'number', isOptional: true },
      ...syncColumns,
    ],
  },
  {
    name: 'examen_logs',
    columns: [{ name: 'date', type: 'string', isIndexed: true }, { name: 'note_id', type: 'string' }, ...syncColumns],
  },
  {
    name: 'practice_learnings',
    columns: [{ name: 'habit_id', type: 'string' }, { name: 'note_id', type: 'string' }, ...syncColumns],
  },
];

// The application a notion was met at (v11), on the v10 `cards`.
export const CARD_COLUMNS_V11: ColumnSchema[] = [{ name: 'application_id', type: 'string', isOptional: true }];

// FROZEN: the v12 migration (Story 26.5) — lessons read away from the PC, a
// queue (the lessons themselves stay in lib/lesson-store.ts's files).
export const LOCAL_TABLES_V12: Array<{ name: string; columns: ColumnSchema[] }> = [
  { name: 'lesson_reads', columns: [{ name: 'lesson_id', type: 'string' }, ...syncColumns] },
];

// v13 (Story 26.6): the tables that were read from the PC first join the
// engine — its key and tombstone on each (and what some lacked). Optional:
// the rows already on the phone read as synced, not deleted. `updated_at`
// can't be optional in WatermelonDB: the rows already there get 0, which
// the engine reads as "no date" (createdAt stands in).
const legacySync: ColumnSchema[] = [
  { name: 'sync_key', type: 'string', isOptional: true },
  { name: 'deleted', type: 'boolean', isOptional: true },
];
export const LEGACY_COLUMNS_V13: Record<string, ColumnSchema[]> = {
  notes: legacySync,
  dreams: legacySync,
  meal_entries: [...legacySync, { name: 'updated_at', type: 'number' }],
  events: legacySync,
  people: [...legacySync, { name: 'birthday', type: 'string', isOptional: true }],
  mentions: [...legacySync, { name: 'updated_at', type: 'number' }],
  weight_logs: [...legacySync, { name: 'updated_at', type: 'number' }],
};

// FROZEN: the v14 migration (Story 27.1) — the watch's days, read from Health
// Connect on the phone (and pulled back for a new phone).
export const LOCAL_TABLES_V14: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'daily_activities',
    columns: [
      { name: 'date', type: 'string', isIndexed: true },
      { name: 'steps', type: 'number', isOptional: true },
      { name: 'active_kcal', type: 'number', isOptional: true },
      { name: 'total_kcal', type: 'number', isOptional: true },
      { name: 'resting_heart_rate', type: 'number', isOptional: true },
      { name: 'sleep_minutes', type: 'number', isOptional: true },
      ...syncColumns,
    ],
  },
];

// FROZEN: the v15 migration (Story 27.3) — what Mel keeps from the Vide's
// list for a while, and the monthly retreats (written by the PC).
export const LOCAL_TABLES_V15: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'prune_keeps',
    columns: [
      { name: 'entity_type', type: 'string' },
      { name: 'entity_id', type: 'string', isIndexed: true },
      { name: 'until', type: 'number' },
      ...syncColumns,
    ],
  },
  {
    name: 'retreats',
    columns: [
      { name: 'month', type: 'string', isIndexed: true },
      { name: 'content_json', type: 'string' },
      ...syncColumns,
    ],
  },
];

// v16 (Story 28.1): when the PC's AI sorted a note (the notes list shows the
// ones still waiting).
export const NOTE_COLUMNS_V16: ColumnSchema[] = [{ name: 'sorted_at', type: 'number', isOptional: true }];

// v17 (Mel, 2026-09-30): the evening tag and QCM score sent with a lesson
// read — optional, the reads already queued carry neither.
export const LESSON_READ_COLUMNS_V17: ColumnSchema[] = [
  { name: 'familiarity', type: 'string', isOptional: true },
  { name: 'evening_right', type: 'number', isOptional: true },
  { name: 'evening_total', type: 'number', isOptional: true },
];

// v18 (Mel, 2026-09-30): the rest of what the watch publishes — optional, the
// days already read carry none.
export const DAILY_ACTIVITY_COLUMNS_V18: ColumnSchema[] = [
  { name: 'distance_m', type: 'number', isOptional: true },
  { name: 'elevation_m', type: 'number', isOptional: true },
  { name: 'deep_sleep_minutes', type: 'number', isOptional: true },
  { name: 'rem_sleep_minutes', type: 'number', isOptional: true },
  { name: 'light_sleep_minutes', type: 'number', isOptional: true },
  { name: 'awake_minutes', type: 'number', isOptional: true },
  { name: 'spo2_avg', type: 'number', isOptional: true },
  { name: 'spo2_min', type: 'number', isOptional: true },
];

// FROZEN: the v18 migration — the watch's own workouts (walks, runs…), Health
// Connect's id as id; `route_json` once read, `route_pushed` once on the PC.
export const LOCAL_TABLES_V18: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'watch_sessions',
    columns: [
      { name: 'date', type: 'string', isIndexed: true },
      { name: 'start_at', type: 'number' },
      { name: 'end_at', type: 'number' },
      { name: 'kind', type: 'string' },
      { name: 'exercise_type', type: 'number' },
      { name: 'title', type: 'string', isOptional: true },
      { name: 'source', type: 'string', isOptional: true },
      { name: 'avg_heart_rate', type: 'number', isOptional: true },
      { name: 'max_heart_rate', type: 'number', isOptional: true },
      { name: 'distance_m', type: 'number', isOptional: true },
      { name: 'elevation_m', type: 'number', isOptional: true },
      { name: 'active_kcal', type: 'number', isOptional: true },
      { name: 'steps', type: 'number', isOptional: true },
      { name: 'linked_workout_id', type: 'string', isOptional: true },
      { name: 'route_json', type: 'string', isOptional: true },
      { name: 'route_pushed', type: 'boolean', isOptional: true },
      ...syncColumns,
    ],
  },
];

// FROZEN: the v19 migration (Mel, 2026-10-04) — the waist taken with a
// weigh-in, and progress photos: the file in the app's documents
// (`local_uri`), `pushed` once copied to the PC, `deleted` until the PC has
// forgotten it too. Not in the sync engine: files go through photo-sync.ts.
export const WEIGHT_LOG_COLUMNS_V19: ColumnSchema[] = [{ name: 'waist_cm', type: 'number', isOptional: true }];

export const LOCAL_TABLES_V19: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'weight_photos',
    columns: [
      { name: 'date', type: 'string', isIndexed: true },
      { name: 'weight_log_id', type: 'string', isOptional: true },
      { name: 'local_uri', type: 'string' },
      { name: 'pushed', type: 'boolean' },
      { name: 'deleted', type: 'boolean' },
      { name: 'created_at', type: 'number' },
      { name: 'updated_at', type: 'number' },
    ],
  },
];

// FROZEN: the v20 migration (Mel, 2026-10-04) — the evening's felt energy
// (1–5) and the morning's forecast, one per day, synced (energy_rating).
export const LOCAL_TABLES_V20: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'energy_ratings',
    columns: [
      { name: 'date', type: 'string', isIndexed: true },
      { name: 'rating', type: 'number' },
      { name: 'forecast', type: 'number', isOptional: true },
      ...syncColumns,
    ],
  },
];

// FROZEN: the v21 migration (Mel, 2026-10-05) — a note's place in Esprit:
// its genre and importance (written by the PC's AI or by Mel), the AI's
// proposal while it hesitates, and Mel's choice waiting to be sent.
export const NOTE_COLUMNS_V21: ColumnSchema[] = [
  { name: 'genre_id', type: 'string', isOptional: true },
  { name: 'importance', type: 'string', isOptional: true },
  { name: 'classified_at', type: 'number', isOptional: true },
  { name: 'genre_proposal_json', type: 'string', isOptional: true },
  { name: 'choice_json', type: 'string', isOptional: true },
];

// v27 (Mel, 2026-10-10) — Cap: a socle N times a week, a project's steps'
// order, a project's why and reward.
export const COLUMNS_V27: Record<string, ColumnSchema[]> = {
  habits: [{ name: 'times_per_week', type: 'number', isOptional: true }],
  tasks: [{ name: 'position', type: 'number', isOptional: true }],
  battles: [
    { name: 'why', type: 'string', isOptional: true },
    { name: 'reward', type: 'string', isOptional: true },
  ],
};

// v26 (Mel, 2026-10-10): an archived note.
export const NOTE_COLUMNS_V26: ColumnSchema[] = [{ name: 'archived_at', type: 'number', isOptional: true }];

// v28 (Mel, 2026-10-12): a note the phone sorted itself (Gemini, the PC
// away) keeps its result and the ids it gave, sent with it to the PC.
export const NOTE_COLUMNS_V28: ColumnSchema[] = [{ name: 'sort_json', type: 'string', isOptional: true }];

// v29 (Mel, 2026-10-17): a fiche the AI wrote from Mel's notes — their ids.
export const NOTE_COLUMNS_V29: ColumnSchema[] = [{ name: 'source_ids_json', type: 'string', isOptional: true }];

// …and the genres themselves (pull-only: written on the PC).
export const LOCAL_TABLES_V21: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'note_genres',
    columns: [
      { name: 'name', type: 'string' },
      { name: 'color', type: 'string' },
      { name: 'description', type: 'string' },
      { name: 'status', type: 'string' },
      ...syncColumns,
    ],
  },
];

// FROZEN: the v22 migration (Mel, 2026-10-05) — a meal estimated by the AI
// from a photo of a dish (« ≈ »).
export const MEAL_COLUMNS_V22: ColumnSchema[] = [{ name: 'estimated', type: 'boolean', isOptional: true }];

// FROZEN: the v25 migration (Mel, 2026-10-06) — the journal: one page a day
// (mood, the guided questions and their answers as JSON, free writing),
// synced (journal_entry).
export const LOCAL_TABLES_V25: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'journal_entries',
    columns: [
      { name: 'date', type: 'string', isIndexed: true },
      { name: 'mood', type: 'number', isOptional: true },
      { name: 'answers_json', type: 'string', isOptional: true },
      { name: 'content', type: 'string' },
      ...syncColumns,
    ],
  },
];

// v31 (Mel, 2026-11-12): a favorite product's own serving (« barre », 21.5 g).
export const FAVORITE_FOOD_COLUMNS_V31: ColumnSchema[] = [
  { name: 'serving_label', type: 'string', isOptional: true },
  { name: 'serving_grams', type: 'number', isOptional: true },
];

// v32 (Mel, 2026-11-30): when a meal was eaten, "HH:mm" — the time it was
// added, changeable.
export const MEAL_COLUMNS_V32: ColumnSchema[] = [{ name: 'time', type: 'string', isOptional: true }];

// FROZEN: the v34 migration (Story 30.4) — Mel's own photo of an exercise,
// one live row per exercise; the file works like the weigh-in photos above
// (exercise-photo-repo.ts, not the sync engine).
export const LOCAL_TABLES_V34: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'exercise_photos',
    columns: [
      { name: 'exercise_id', type: 'string', isIndexed: true },
      { name: 'local_uri', type: 'string' },
      { name: 'pushed', type: 'boolean' },
      { name: 'deleted', type: 'boolean' },
      { name: 'created_at', type: 'number' },
      { name: 'updated_at', type: 'number' },
    ],
  },
];

// FROZEN: the v35 migration (Story 31.1) — the journey's ledger, one row per
// earned action, synced by the engine (xp_event). `(source, source_id)` is the
// natural key; `day` is the local "YYYY-MM-DD" the action happened.
export const LOCAL_TABLES_V35: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'xp_events',
    columns: [
      { name: 'day', type: 'string', isIndexed: true },
      { name: 'ring', type: 'string' },
      { name: 'source', type: 'string', isIndexed: true },
      { name: 'source_id', type: 'string', isIndexed: true },
      { name: 'amount', type: 'number' },
      { name: 'proof', type: 'string' },
      { name: 'rules_version', type: 'number' },
      { name: 'legacy', type: 'boolean' },
      ...syncColumns,
    ],
  },
];

// Story 31.3 (v36): the streak's bonus in percent, frozen into the event when it
// was earned. A plain column added to the v35 table.
export const XP_EVENT_COLUMNS_V36: ColumnSchema[] = [{ name: 'bonus_pct', type: 'number' }];

// FROZEN: the v37 migration (Story 31.4) — the quest Mel accepted for one week,
// synced by the engine (weekly_quest). `week_start` is the Monday "YYYY-MM-DD"
// (the natural key); `goals` is the JSON [{kind, target, ring, ref?}]; the
// progress is never stored (derived from the ledger each time).
export const LOCAL_TABLES_V37: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'weekly_quests',
    columns: [
      { name: 'week_start', type: 'string', isIndexed: true },
      { name: 'goals', type: 'string' },
      { name: 'status', type: 'string' },
      { name: 'bonus_xp', type: 'number' },
      { name: 'resolved_at', type: 'number', isOptional: true },
      ...syncColumns,
    ],
  },
];

// FROZEN: the v38 migration (Story 31.5) — the weekly chapter of the adventure,
// synced by the engine (chapter). `week_start` is the Monday "YYYY-MM-DD" (the
// natural key); `facts` is the JSON object the text was written from.
export const LOCAL_TABLES_V38: Array<{ name: string; columns: ColumnSchema[] }> = [
  {
    name: 'chapters',
    columns: [
      { name: 'week_start', type: 'string', isIndexed: true },
      { name: 'text', type: 'string' },
      { name: 'origin', type: 'string' },
      { name: 'region_id', type: 'string' },
      { name: 'facts', type: 'string' },
      ...syncColumns,
    ],
  },
];
