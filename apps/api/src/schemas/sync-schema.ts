import { z } from 'zod'

// Mirrors packages/types/src/sync.ts's SyncOperation — validates the
// envelope only; `payload` is validated per-entityType against the same
// create schema the online route for that entity uses (sync-service.ts).
export const syncOperationSchema = z.object({
  idempotencyKey: z.string().min(1),
  operationType: z.enum(['create', 'update', 'delete']),
  entityType: z.enum([
    'note',
    'dream',
    'habit_log',
    'meal_entry',
    'event',
    'person',
    'mention',
    'weight_log',
    'exercise',
    'workout_log',
    'workout_exercise',
    'workout_set',
    'habit',
    'event_category',
    'event_completion',
    'recipe',
    'recipe_draft',
    'favorite_food',
    'task',
    'place',
    'fact',
    'card',
    'job_application',
    'job_interview',
    'battle',
    'examen_log',
    'practice_learning',
    'lesson_read',
    'prune_keep',
    'energy_rating',
    'journal_entry',
    'note_genre',
    'xp_event',
    'weekly_quest',
    'chapter',
  ]),
  entityId: z.string().uuid(),
  payload: z.record(z.unknown()),
  clientTimestamp: z.string().datetime(),
})
export type SyncOperationInput = z.infer<typeof syncOperationSchema>

// AC5: bounded batch size (up to 50 ops must process in <10s) — also caps
// worst-case request size/processing time for any batch, not just the
// documented happy path.
export const syncRequestSchema = z.object({
  operations: z.array(syncOperationSchema).max(50),
})

// Epic 26 — GET /sync/snapshot?tables=habit,habit_log,…
export const SNAPSHOT_TABLES = [
  'habit',
  'habit_log',
  'event_category',
  'event_completion',
  'recipe',
  'recipe_draft',
  'favorite_food',
  'task',
  'place',
  'fact',
  'card',
  'job_application',
  'job_interview',
  'battle',
  'examen_log',
  'practice_learning',
  'lesson_read',
  'person',
  'mention',
  'weight_log',
  'note',
  'dream',
  'meal_entry',
  'event',
  'daily_activity',
  'watch_session',
  'prune_keep',
  'energy_rating',
  'journal_entry',
  'retreat',
  'note_genre',
  'xp_event',
  'weekly_quest',
  'chapter',
] as const
export const syncSnapshotQuerySchema = z.object({
  tables: z
    .string()
    .transform((value) => value.split(',').map((table) => table.trim()).filter(Boolean))
    .pipe(z.array(z.enum(SNAPSHOT_TABLES)).min(1)),
})
