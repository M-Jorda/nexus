import type { DailyActivityRow, FavoriteFood, RecipeIngredient, WatchSession } from './api'
import type {
  EnergyRating,
  JournalEntry,
  BattleStatus,
  Card,
  Fact,
  JobApplication,
  JobInterview,
  Dream,
  Event,
  MealEntry,
  Mention,
  Note,
  Person,
  Place,
  RecipeDraft,
  Retreat,
  NoteGenre,
  Task,
  WeightLog,
  XpEvent,
  WeeklyQuest,
  Chapter,
} from './entities'

export interface SyncOperation {
  idempotencyKey: string
  operationType: 'create' | 'update' | 'delete'
  entityType:
    | 'note'
    | 'dream'
    | 'habit_log'
    | 'meal_entry'
    | 'event'
    | 'person'
    | 'mention'
    | 'weight_log'
    // Epic 12 training — versioned idempotency keys "<id>:<version>" and
    // real `delete` operations (see apps/api/src/services/training-sync.ts).
    | 'exercise'
    | 'workout_log'
    | 'workout_exercise'
    | 'workout_set'
    // Epic 26 (local-first): same contract as training, read back through
    // GET /sync/snapshot (apps/api/src/services/generic-sync.ts).
    | 'habit'
    | 'event_category'
    | 'event_completion'
    | 'recipe'
    | 'recipe_draft'
    | 'favorite_food'
    | 'task'
    | 'place'
    | 'fact'
    | 'card'
    | 'job_application'
    | 'job_interview'
    | 'battle'
    | 'examen_log'
    | 'practice_learning'
    | 'lesson_read'
    | 'prune_keep'
    | 'energy_rating'
    | 'journal_entry'
    // Mel, 2026-10-12: Esprit's genres, edited on the phone too.
    | 'note_genre'
    // Story 31.1: the journey's ledger.
    | 'xp_event'
    // Story 31.4: the week's accepted quest.
    | 'weekly_quest'
    // Story 31.5: the week's chapter.
    | 'chapter'
  entityId: string
  payload: Record<string, unknown>
  clientTimestamp: string
}

export interface SyncRequest {
  operations: SyncOperation[]
}

export interface SyncResult {
  idempotencyKey: string
  success: boolean
  error?: string
}

export interface SyncResponse {
  results: SyncResult[]
  processedAt: string
}

// Epic 26 — GET /api/v1/sync/snapshot?tables=…: the user's rows of each
// requested table, as the phone stores them (a row missing was deleted).
export type SyncSnapshotTable =
  | 'habit'
  | 'habit_log'
  | 'event_category'
  | 'event_completion'
  | 'recipe'
  | 'recipe_draft'
  | 'favorite_food'
  | 'task'
  | 'place'
  | 'fact'
  | 'card'
  | 'job_application'
  | 'job_interview'
  | 'battle'
  | 'examen_log'
  | 'practice_learning'
  | 'lesson_read'
  | 'person'
  | 'mention'
  | 'weight_log'
  | 'note'
  | 'dream'
  | 'meal_entry'
  | 'event'
  | 'daily_activity'
  // Mel, 2026-09-30: the watch's own workouts (walks, runs) and their routes.
  | 'watch_session'
  | 'prune_keep'
  | 'energy_rating'
  | 'journal_entry'
  | 'retreat'
  | 'note_genre'
  | 'xp_event'
  | 'weekly_quest'
  | 'chapter'

export interface SnapshotHabit {
  id: string
  name: string
  icon: string
  colour: string
  frequency: string
  archived: boolean
  socle: boolean
  socleRequired: boolean
  autoRule: string | null
  minimal: string | null
  // Mel, 2026-10-10: N times a week (null: every day).
  timesPerWeek?: number | null
  createdAt: string
  updatedAt: string
}

export interface SnapshotHabitLog {
  id: string
  habitId: string
  date: string
  completed: boolean
  createdAt: string
}

export interface SnapshotEventCategory {
  id: string
  name: string
  color: string
  position: number
}

export interface SnapshotEventCompletion {
  id: string
  eventId: string
  date: string
  createdAt: string
}

// Story 26.2 — a recipe travels with its ingredients (one document).
export interface SnapshotRecipe {
  id: string
  name: string
  portions: number
  favorite: boolean
  lastUsedAt: string
  ingredients: RecipeIngredient[]
}

export interface SyncSnapshot {
  generatedAt: string
  habit?: SnapshotHabit[]
  habit_log?: SnapshotHabitLog[]
  event_category?: SnapshotEventCategory[]
  event_completion?: SnapshotEventCompletion[]
  recipe?: SnapshotRecipe[]
  recipe_draft?: RecipeDraft[]
  favorite_food?: FavoriteFood[]
  task?: Task[]
  place?: Place[]
  fact?: Fact[]
  // Story 26.4: with the application a notion was met at.
  card?: Array<Card & { applicationId: string | null }>
  job_application?: SnapshotJobApplication[]
  job_interview?: SnapshotJobInterview[]
  battle?: SnapshotBattle[]
  examen_log?: SnapshotExamenLog[]
  // A queue: the server keeps nothing to read back (always empty).
  practice_learning?: Array<{ id: string }>
  // Story 26.5: a queue too (a lesson read offline).
  lesson_read?: Array<{ id: string }>
  // Story 26.6: the tables that were read from the PC first.
  person?: Person[]
  mention?: Mention[]
  weight_log?: WeightLog[]
  note?: Note[]
  dream?: Dream[]
  meal_entry?: MealEntry[]
  event?: Event[]
  // Story 27.1: the watch's days (pushed by the phone), for a new phone.
  daily_activity?: Array<Omit<DailyActivityRow, 'updatedAt'> & { id: string; updatedAt: string }>
  watch_session?: WatchSession[]
  // Story 27.3: what Mel keeps from the Vide's list, and the monthly retreats.
  prune_keep?: Array<{ id: string; entityType: 'socle' | 'task'; entityId: string; until: string }>
  retreat?: Retreat[]
  // Mel, 2026-10-05: Esprit's genres (written on the PC).
  note_genre?: NoteGenre[]
  // Mel, 2026-10-04: the evening's felt energy, for a new phone.
  energy_rating?: EnergyRating[]
  // Mel, 2026-10-06: the journal, for a new phone.
  journal_entry?: JournalEntry[]
  // Story 31.1: the journey's ledger (all of it: the Héritage is old).
  xp_event?: XpEvent[]
  // Story 31.4: the weeks' accepted quests.
  weekly_quest?: WeeklyQuest[]
  // Story 31.5: the journal of chapters.
  chapter?: Chapter[]
}

// Story 26.4 — applications, their interviews apart (the AI adds some).
export type SnapshotJobApplication = Omit<JobApplication, 'interviews' | 'cards'>
export type SnapshotJobInterview = JobInterview & { applicationId: string }

export interface SnapshotBattle {
  id: string
  title: string
  deadline: string
  status: BattleStatus
  // Mel, 2026-10-10 — Cap.
  why?: string | null
  reward?: string | null
  createdAt: string
  updatedAt: string
  finishedAt: string | null
}

export interface SnapshotExamenLog {
  id: string
  date: string
  noteId: string
  createdAt: string
}
