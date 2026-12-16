import { Q, type Model } from '@nozbe/watermelondb';
import type {
  EnergyRating,
  JournalEntry,
  XpEvent,
  WeeklyQuest,
  Chapter,
  SnapshotEventCategory,
  SnapshotEventCompletion,
  SnapshotHabit,
  SnapshotHabitLog,
  SnapshotRecipe,
  FavoriteFood,
  RecipeDraft,
  Task,
  Place,
  Fact,
  Card,
  SnapshotBattle,
  SnapshotExamenLog,
  SnapshotJobApplication,
  SnapshotJobInterview,
  Person,
  Mention,
  WeightLog,
  Note,
  Dream,
  MealEntry,
  Event,
  DailyActivityRow,
  WatchSession,
  Retreat,
  NoteGenre,
  SyncOperation,
  SyncSnapshotTable,
} from '@nexus/types';
import { database } from './database';
import { canReachPc } from './can-reach-pc';
import { isSortingHere, sortProtectedIds } from '../ai/sort-here';
import * as syncApi from '../api/sync.api';
import type { HabitModel } from './models/HabitModel';
import type { HabitLogModel } from './models/HabitLogModel';
import type { EventCategoryModel } from './models/EventCategoryModel';
import type { EventCompletionModel } from './models/EventCompletionModel';
import type { RecipeModel } from './models/RecipeModel';
import type { RecipeDraftModel } from './models/RecipeDraftModel';
import type { FavoriteFoodModel } from './models/FavoriteFoodModel';
import type { TaskModel } from './models/TaskModel';
import type { PlaceModel } from './models/PlaceModel';
import type { FactModel } from './models/FactModel';
import type { CardModel } from './models/CardModel';
import type { BattleModel } from './models/BattleModel';
import type { JobApplicationModel } from './models/JobApplicationModel';
import type { JobInterviewModel } from './models/JobInterviewModel';
import type { ExamenLogModel } from './models/ExamenLogModel';
import type { PracticeLearningModel } from './models/PracticeLearningModel';
import type { LessonReadModel } from './models/LessonReadModel';
import type { PersonModel } from './models/PersonModel';
import type { WeightLogModel } from './models/WeightLogModel';
import type { MentionModel } from './models/MentionModel';
import type { NoteModel } from './models/NoteModel';
import type { DreamModel } from './models/DreamModel';
import type { MealEntryModel } from './models/MealEntryModel';
import type { EventModel } from './models/EventModel';
import type { DailyActivityModel } from './models/DailyActivityModel';
import type { WatchSessionModel } from './models/WatchSessionModel';
import type { PruneKeepModel } from './models/PruneKeepModel';
import type { RetreatModel } from './models/RetreatModel';
import type { NoteGenreModel } from './models/NoteGenreModel';
import type { EnergyRatingModel } from './models/EnergyRatingModel';
import { sanitizeAnswers, type JournalEntryModel } from './models/JournalEntryModel';
import type { XpEventModel } from './models/XpEventModel';
import type { WeeklyQuestModel } from './models/WeeklyQuestModel';
import type { ChapterModel } from './models/ChapterModel';
import { markLedgerHydrated } from './xp-repo';
// SDK 54+: the classic functions live in /legacy (from the root they throw).
import * as FileSystem from 'expo-file-system/legacy';
import { getAudioExtension } from '../lib/audio-file';

// Epic 26 (local-first, 2026-09-30) — the sync engine of the tables the phone
// owns. Same contract as training (training-sync-plan.ts): each local change
// gets a fresh `sync_key`, sent as the idempotency key; a delete is a
// tombstone (`deleted`) sent as a `delete` operation and destroyed once
// acknowledged. The pull is a snapshot (GET /sync/snapshot): unsent local
// rows are never overwritten, synced rows missing from it were deleted.
//
// A table is declared once (TABLES below): its entity type, its pass —
// `parents` go before the legacy create-only tables (an offline event may
// point at an offline category), `children` after them (a completion needs
// its event) — what it sends, and how a snapshot row fills it.

export type LocalTable =
  | 'habits'
  | 'event_categories'
  | 'habit_logs'
  | 'event_completions'
  | 'recipes'
  | 'recipe_drafts'
  | 'favorite_foods'
  | 'tasks'
  | 'places'
  | 'facts'
  | 'cards'
  | 'battles'
  | 'job_applications'
  | 'job_interviews'
  | 'examen_logs'
  | 'practice_learnings'
  | 'lesson_reads'
  | 'people'
  | 'weight_logs'
  | 'mentions'
  | 'notes'
  | 'dreams'
  | 'meal_entries'
  | 'events'
  | 'daily_activities'
  | 'watch_sessions'
  | 'prune_keeps'
  | 'retreats'
  | 'energy_ratings'
  | 'journal_entries'
  | 'note_genres'
  | 'xp_events'
  | 'weekly_quests'
  | 'chapters';
type Pass = 'parents' | 'children';

export interface LocalSyncRecord extends Model {
  pendingSync: boolean;
  createdAt: Date;
  // Null on habit_logs rows from before v8: their id is their key, as the
  // legacy sync sent it (the server's ledger already knows it).
  syncKey: string | null;
  deleted: boolean | null;
  updatedAt: Date;
}

interface SnapshotRow {
  id: string;
  createdAt?: string;
  updatedAt?: string;
}

interface TableSpec {
  table: LocalTable;
  // Absent: pull-only (never pushed through this engine).
  entityType?: SyncOperation['entityType'];
  // The phone's own reading (the watch's days, pushed by their own route):
  // the server only fills what the phone lacks, nothing is pruned.
  localWins?: true;
  snapshot: SyncSnapshotTable;
  pass: Pass;
  // May read a file (a voice note's audio): hence a promise.
  payload: (record: Model) => Record<string, unknown> | Promise<Record<string, unknown>>;
  fill: (record: Model, row: SnapshotRow) => void;
  // Once the server has it (e.g. drop the local copy of a note's audio).
  afterSuccess?: (record: Model) => Promise<void>;
  // One row per (parent, day): a server row matching an unsent local one is
  // skipped (the server gives these rows its own ids).
  naturalKey?: { local: (record: Model) => string; remote: (row: SnapshotRow) => string };
}

const TABLES: TableSpec[] = [
  {
    table: 'habits',
    entityType: 'habit',
    snapshot: 'habit',
    pass: 'parents',
    payload: (record) => {
      const habit = record as HabitModel;
      return {
        name: habit.name,
        icon: habit.icon,
        colour: habit.colour,
        frequency: habit.frequency,
        archived: habit.archived,
        socle: habit.socle,
        socleRequired: habit.socleRequired,
        autoRule: habit.autoRule,
        minimal: habit.minimal,
        // Mel, 2026-10-10: N times a week.
        timesPerWeek: habit.timesPerWeek ?? null,
      };
    },
    fill: (record, row) => {
      const habit = record as HabitModel;
      const from = row as SnapshotHabit;
      habit.name = from.name;
      habit.icon = from.icon;
      habit.colour = from.colour;
      habit.frequency = from.frequency;
      habit.archived = from.archived;
      habit.socle = from.socle;
      habit.socleRequired = from.socleRequired;
      habit.autoRule = from.autoRule;
      habit.minimal = from.minimal;
      habit.timesPerWeek = from.timesPerWeek ?? null;
    },
  },
  {
    table: 'event_categories',
    entityType: 'event_category',
    snapshot: 'event_category',
    pass: 'parents',
    payload: (record) => {
      const category = record as EventCategoryModel;
      return { name: category.name, color: category.color, position: category.position };
    },
    fill: (record, row) => {
      const category = record as EventCategoryModel;
      const from = row as SnapshotEventCategory;
      category.name = from.name;
      category.color = from.color;
      category.position = from.position;
    },
  },
  {
    table: 'recipes',
    entityType: 'recipe',
    snapshot: 'recipe',
    pass: 'parents',
    payload: (record) => {
      const recipe = record as RecipeModel;
      return {
        name: recipe.name,
        portions: recipe.portions,
        favorite: recipe.favorite,
        ingredients: recipe.ingredients,
        lastUsedAt: recipe.lastUsedAt.toISOString(),
      };
    },
    fill: (record, row) => {
      const recipe = record as RecipeModel;
      const from = row as unknown as SnapshotRecipe;
      recipe.name = from.name;
      recipe.portions = from.portions;
      recipe.favorite = from.favorite;
      recipe.lastUsedAt = new Date(from.lastUsedAt);
      recipe.ingredients = from.ingredients;
    },
  },
  {
    table: 'recipe_drafts',
    entityType: 'recipe_draft',
    snapshot: 'recipe_draft',
    pass: 'parents',
    // Only ever sent as a delete (the AI writes drafts).
    payload: () => ({}),
    fill: (record, row) => {
      const draft = record as RecipeDraftModel;
      const from = row as unknown as RecipeDraft;
      draft.name = from.name;
      draft.portions = from.portions;
      draft.ingredients = from.ingredients;
      draft.origin = from.origin;
      draft.sourceNoteId = from.sourceNoteId;
    },
  },
  {
    table: 'favorite_foods',
    entityType: 'favorite_food',
    snapshot: 'favorite_food',
    pass: 'parents',
    // A delete carries the name too: one favorite per name on the server.
    payload: (record) => {
      const food = record as FavoriteFoodModel;
      return {
        name: food.name,
        calories: food.calories,
        protein: food.protein,
        carbs: food.carbs,
        fat: food.fat,
        ...(food.source === 'ciqual' || food.source === 'openfoodfacts' ? { source: food.source } : {}),
        ...(food.servingGrams ? { servingGrams: food.servingGrams } : {}),
        ...(food.servingLabel ? { servingLabel: food.servingLabel } : {}),
      };
    },
    fill: (record, row) => {
      const food = record as FavoriteFoodModel;
      const from = row as unknown as FavoriteFood;
      food.name = from.name;
      food.calories = from.calories;
      food.protein = from.protein;
      food.carbs = from.carbs;
      food.fat = from.fat;
      food.source = from.source ?? null;
      food.servingLabel = from.servingLabel ?? null;
      food.servingGrams = from.servingGrams ?? null;
    },
    naturalKey: {
      local: (record) => (record as FavoriteFoodModel).name,
      remote: (row) => (row as unknown as FavoriteFood).name,
    },
  },
  {
    // Before the tasks: a battle's steps point at it.
    table: 'battles',
    entityType: 'battle',
    snapshot: 'battle',
    pass: 'parents',
    payload: (record) => {
      const battle = record as BattleModel;
      return {
        title: battle.title,
        deadline: battle.deadline,
        status: battle.status,
        finishedAt: battle.finishedAt ? battle.finishedAt.toISOString() : null,
        // Mel, 2026-10-10 — Cap.
        why: battle.why ?? null,
        reward: battle.reward ?? null,
      };
    },
    fill: (record, row) => {
      const battle = record as BattleModel;
      const from = row as unknown as SnapshotBattle;
      battle.title = from.title;
      battle.deadline = from.deadline;
      battle.status = from.status;
      battle.finishedAt = from.finishedAt ? new Date(from.finishedAt) : null;
      battle.why = from.why ?? null;
      battle.reward = from.reward ?? null;
    },
  },
  {
    table: 'job_applications',
    entityType: 'job_application',
    snapshot: 'job_application',
    pass: 'parents',
    payload: (record) => {
      const application = record as JobApplicationModel;
      return {
        company: application.company,
        role: application.role,
        status: application.status,
        appliedAt: application.appliedAt,
        notes: application.notes,
      };
    },
    fill: (record, row) => {
      const application = record as JobApplicationModel;
      const from = row as unknown as SnapshotJobApplication;
      application.company = from.company;
      application.role = from.role;
      application.status = from.status;
      application.appliedAt = from.appliedAt;
      application.notes = from.notes;
      application.origin = from.origin;
      application.sourceNoteId = from.sourceNoteId;
    },
  },
  {
    table: 'tasks',
    entityType: 'task',
    snapshot: 'task',
    pass: 'parents',
    payload: (record) => {
      const task = record as TaskModel;
      return {
        title: task.title,
        dueDate: task.dueDate,
        dueTime: task.dueDate ? task.dueTime : null,
        done: task.doneAt !== null,
        battleId: task.battleId,
        // The examen's plan, settled here (2026-10-10).
        origin: task.origin,
        // A project's step's place (2026-10-10).
        position: task.position ?? null,
        // Mel, 2026-10-12: its note, kept by a row put back by « Annuler » (the PC reads it on a create only).
        sourceNoteId: task.sourceNoteId ?? null,
      };
    },
    fill: (record, row) => {
      const task = record as TaskModel;
      const from = row as unknown as Task;
      task.title = from.title;
      task.dueDate = from.dueDate;
      task.dueTime = from.dueTime;
      task.doneAt = from.doneAt ? new Date(from.doneAt) : null;
      task.origin = from.origin;
      task.sourceNoteId = from.sourceNoteId;
      task.battleId = from.battleId;
      task.position = from.position ?? null;
    },
  },
  {
    table: 'places',
    entityType: 'place',
    snapshot: 'place',
    pass: 'parents',
    payload: (record) => {
      const place = record as PlaceModel;
      return { name: place.name, address: place.address, note: place.note };
    },
    fill: (record, row) => {
      const place = record as PlaceModel;
      const from = row as unknown as Place;
      place.name = from.name;
      place.address = from.address;
      place.note = from.note;
      place.origin = from.origin;
      place.sourceNoteId = from.sourceNoteId;
    },
  },
  {
    table: 'cards',
    entityType: 'card',
    snapshot: 'card',
    pass: 'parents',
    // The form's fields only: the socle / person links are the AI's.
    payload: (record) => {
      const card = record as CardModel;
      return {
        kind: card.kind,
        title: card.title,
        body: card.body,
        problem: card.problem,
        fix: card.fix,
        project: card.project,
        context: card.context,
        source: card.source,
      };
    },
    fill: (record, row) => {
      const card = record as CardModel;
      const from = row as unknown as Card;
      card.kind = from.kind;
      card.title = from.title;
      card.body = from.body;
      card.problem = from.problem;
      card.fix = from.fix;
      card.project = from.project;
      card.context = from.context;
      card.origin = from.origin;
      card.sourceNoteId = from.sourceNoteId;
      card.habitId = from.habitId;
      card.source = from.source;
      card.personId = from.personId;
      card.applicationId = (from as Card & { applicationId?: string | null }).applicationId ?? null;
    },
  },
  {
    table: 'facts',
    entityType: 'fact',
    snapshot: 'fact',
    // After the people (legacy tables) and the places it belongs to.
    pass: 'children',
    payload: (record) => {
      const fact = record as FactModel;
      return {
        ...(fact.personId ? { personId: fact.personId } : { placeId: fact.placeId }),
        text: fact.text,
        // Mel, 2026-10-12: as the AI filed it, for a row put back by « Annuler » (a create only).
        origin: fact.origin,
        sourceNoteId: fact.sourceNoteId ?? null,
      };
    },
    fill: (record, row) => {
      const fact = record as FactModel;
      const from = row as unknown as Fact;
      fact.personId = from.personId;
      fact.placeId = from.placeId;
      fact.text = from.text;
      fact.origin = from.origin;
      fact.sourceNoteId = from.sourceNoteId;
    },
  },
  {
    table: 'job_interviews',
    entityType: 'job_interview',
    snapshot: 'job_interview',
    pass: 'children',
    payload: (record) => {
      const interview = record as JobInterviewModel;
      return { applicationId: interview.applicationId, date: interview.date, notes: interview.notes };
    },
    fill: (record, row) => {
      const interview = record as JobInterviewModel;
      const from = row as unknown as SnapshotJobInterview;
      interview.applicationId = from.applicationId;
      interview.date = from.date;
      interview.notes = from.notes;
      interview.sourceNoteId = from.sourceNoteId;
    },
  },
  {
    // After the notes (legacy tables) its dictation made.
    table: 'examen_logs',
    entityType: 'examen_log',
    snapshot: 'examen_log',
    pass: 'children',
    payload: (record) => {
      const log = record as ExamenLogModel;
      return { date: log.date, noteId: log.noteId };
    },
    fill: (record, row) => {
      const log = record as ExamenLogModel;
      const from = row as unknown as SnapshotExamenLog;
      log.date = from.date;
      log.noteId = from.noteId;
    },
    naturalKey: {
      local: (record) => (record as ExamenLogModel).date,
      remote: (row) => (row as unknown as SnapshotExamenLog).date,
    },
  },
  {
    // A queue: the snapshot is always empty, so a sent learning is dropped.
    table: 'practice_learnings',
    entityType: 'practice_learning',
    snapshot: 'practice_learning',
    pass: 'children',
    payload: (record) => {
      const learning = record as PracticeLearningModel;
      return { habitId: learning.habitId, noteId: learning.noteId };
    },
    fill: () => undefined,
  },
  {
    // A queue too (Story 26.5): a lesson read away from the PC.
    table: 'lesson_reads',
    entityType: 'lesson_read',
    snapshot: 'lesson_read',
    pass: 'parents',
    payload: (record) => {
      const read = record as LessonReadModel;
      return {
        lessonId: read.lessonId,
        ...(read.familiarity ? { familiarity: read.familiarity } : {}),
        ...(read.eveningRight !== null && read.eveningTotal !== null
          ? { eveningRight: read.eveningRight, eveningTotal: read.eveningTotal }
          : {}),
      };
    },
    fill: () => undefined,
  },
  {
    // After the domains (declared first), before its checks and mentions.
    table: 'events',
    entityType: 'event',
    snapshot: 'event',
    pass: 'parents',
    payload: (record) => {
      const event = record as EventModel;
      return {
        title: event.title,
        date: event.eventDate,
        startTime: event.startTime,
        endTime: event.endTime,
        description: event.description,
        allDay: event.allDay,
        kind: event.kind,
        endDate: event.endDate,
        recurrence: event.recurrence,
        recurrenceDays: event.recurrenceDays ?? [],
        recurrenceUntil: event.recurrenceUntil,
        priority: event.priority,
        autoRule: event.autoRule,
        remindDaysBefore: event.remindDaysBefore,
        categoryId: event.categoryId,
        place: event.place,
      };
    },
    fill: (record, row) => {
      const event = record as EventModel;
      const from = row as unknown as Event;
      event.title = from.title;
      event.eventDate = from.date;
      event.startTime = from.startTime;
      event.endTime = from.endTime;
      event.description = from.description;
      event.allDay = from.allDay;
      event.kindRaw = from.kind;
      event.endDate = from.endDate;
      event.recurrence = from.recurrence;
      event.recurrenceDays = from.recurrenceDays;
      event.recurrenceUntil = from.recurrenceUntil;
      event.priorityRaw = from.priority;
      event.autoRule = from.autoRule;
      event.remindDaysBefore = from.remindDaysBefore;
      event.categoryId = from.categoryId;
      // An older server has no `place`: keep what is stored on the phone.
      if (from.place !== undefined) event.place = from.place;
    },
  },
  {
    table: 'meal_entries',
    entityType: 'meal_entry',
    snapshot: 'meal_entry',
    pass: 'parents',
    payload: (record) => {
      const meal = record as MealEntryModel;
      return {
        date: meal.date,
        mealType: meal.mealType,
        food: meal.food,
        calories: meal.calories,
        protein: meal.protein,
        carbs: meal.carbs,
        fat: meal.fat,
        quantity: meal.quantity,
        unit: meal.unit,
        ...(meal.estimated ? { estimated: true } : {}),
        ...(meal.time ? { time: meal.time } : {}),
      };
    },
    fill: (record, row) => {
      const meal = record as MealEntryModel;
      const from = row as unknown as MealEntry;
      meal.date = from.date;
      meal.mealType = from.mealType;
      meal.food = from.food;
      meal.calories = from.calories;
      meal.protein = from.protein;
      meal.carbs = from.carbs;
      meal.fat = from.fat;
      meal.quantity = from.quantity;
      meal.unit = from.unit;
      meal.estimated = from.estimated ?? false;
      meal.time = from.time ?? null;
    },
  },
  {
    // Mel, 2026-10-05 — Esprit's genres; written on the phone too since
    // 2026-10-12 (Mel's edits, Gemini's proposals away from the PC) — before
    // the notes, which may name a genre proposed here.
    table: 'note_genres',
    entityType: 'note_genre',
    snapshot: 'note_genre',
    pass: 'parents',
    payload: (record) => {
      const genre = record as NoteGenreModel;
      return { name: genre.name, color: genre.color, description: genre.description, status: genre.status };
    },
    fill: (record, row) => {
      const genre = record as NoteGenreModel;
      const from = row as unknown as NoteGenre;
      genre.name = from.name;
      genre.color = from.color;
      genre.description = from.description;
      genre.status = from.status;
    },
  },
  {
    // Before the mentions, examens and learnings pointing at them.
    table: 'notes',
    entityType: 'note',
    snapshot: 'note',
    pass: 'parents',
    // A voice note waiting for its transcript carries its audio (the
    // server writes the bytes and queues the transcription); the phone's
    // own transcript, if any, comes along.
    payload: async (record) => {
      const note = record as NoteModel;
      if (note.deleted) return {};
      // Mel, 2026-10-12 — being sorted here (Gemini, the PC away): it goes
      // once sorted, or the PC, back meanwhile, would sort it too.
      if (isSortingHere(note.id)) throw new Error('being sorted on the phone');
      // Mel, 2026-10-12: when it was said, not when it reached the PC — the
      // sort reads « demain » from it (an examen sent the next morning).
      const createdAt = note.createdAt?.getTime() > 0 ? { createdAt: note.createdAt.toISOString() } : {};
      if (note.pendingTranscription && note.audioPath) {
        const audioBase64 = await FileSystem.readAsStringAsync(note.audioPath, {
          encoding: FileSystem.EncodingType.Base64,
        });
        return {
          pendingTranscription: true,
          audioBase64,
          audioExtension: getAudioExtension(note.audioPath),
          ...(note.content.trim() && { content: note.content }),
          ...createdAt,
          ...(note.choice ? { choice: note.choice } : {}),
        };
      }
      // Mel, 2026-10-05: Mel's choice in Esprit (a star, a genre) goes along.
      return {
        content: note.content,
        ...createdAt,
        ...(note.choice ? { choice: note.choice } : {}),
        // Mel, 2026-10-12: put back by « Annuler » after the PC had it — not sorted again.
        ...(note.sortedAt && !note.phoneSort ? { sortedAt: note.sortedAt.toISOString() } : {}),
        // Sorted here: the PC files its result under the same ids (sort-here.ts).
        ...(note.phoneSort ? { sortedHere: note.phoneSort } : {}),
        // Mel, 2026-10-17 — a fiche written or completed here (classify-here.ts).
        ...(note.sourceIds?.length ? { sourceIds: note.sourceIds } : {}),
        // Mel, 2026-10-12 — its place in Esprit (filed here by Gemini, the PC
        // away): taken by the PC unless it filed the note itself.
        ...(note.classifiedAt &&
        (note.importance === 'high' || note.importance === 'normal' || note.importance === 'app')
          ? {
              classifiedHere: {
                importance: note.importance,
                genreId: note.genreId ?? null,
                options: note.genreProposal?.options ?? [],
              },
            }
          : {}),
      };
    },
    // The server has its own copy of the audio now — and Mel's choice.
    afterSuccess: async (record) => {
      const note = record as NoteModel;
      if (note.choice || note.phoneSort) {
        await note.update((n) => {
          n.choice = null;
          // The PC has its rows now: the copies are its own from the next pull.
          n.phoneSort = null;
        });
      }
      if (note.audioPath) await FileSystem.deleteAsync(note.audioPath, { idempotent: true });
    },
    fill: (record, row) => {
      const note = record as NoteModel;
      const from = row as unknown as Note;
      note.content = from.content;
      note.tags = from.tags;
      note.language = from.language;
      note.pendingTranscription = from.pendingTranscription;
      note.sortedAt = from.sortedAt ? new Date(from.sortedAt) : null;
      note.genreId = from.genreId ?? null;
      note.importance = from.importance ?? null;
      note.classifiedAt = from.classifiedAt ? new Date(from.classifiedAt) : null;
      note.genreProposal = from.genreProposal ?? null;
      note.sourceIds = from.sourceIds ?? [];
      // A choice not sent yet keeps the phone's archive state.
      if (note.choice?.archived === undefined) note.archivedAt = from.archivedAt ? new Date(from.archivedAt) : null;
      // Transcribed: the audio is gone, a later edit sends the text.
      if (!from.pendingTranscription) note.audioPath = null;
    },
  },
  {
    table: 'dreams',
    entityType: 'dream',
    snapshot: 'dream',
    pass: 'parents',
    payload: (record) => {
      const dream = record as DreamModel;
      return {
        ...(dream.title ? { title: dream.title } : {}),
        narrative: dream.narrative,
        emotions: dream.emotions,
        symbols: dream.symbols,
        ...(dream.clarityRating !== null ? { clarityRating: dream.clarityRating } : {}),
      };
    },
    fill: (record, row) => {
      const dream = record as DreamModel;
      const from = row as unknown as Dream;
      dream.title = from.title;
      dream.narrative = from.narrative;
      dream.emotions = from.emotions;
      dream.symbols = from.symbols;
      dream.clarityRating = from.clarityRating;
    },
  },
  {
    table: 'people',
    entityType: 'person',
    snapshot: 'person',
    pass: 'parents',
    payload: (record) => {
      const person = record as PersonModel;
      return {
        name: person.name,
        photoUrl: person.photoUrl,
        relationType: person.relationType,
        note: person.note,
        links: person.links,
        birthday: person.birthday ?? null,
      };
    },
    fill: (record, row) => {
      const person = record as PersonModel;
      const from = row as unknown as Person;
      person.name = from.name;
      person.photoUrl = from.photoUrl;
      person.relationType = from.relationType;
      person.note = from.note;
      person.links = from.links;
      person.birthday = from.birthday ?? null;
    },
  },
  {
    table: 'weight_logs',
    entityType: 'weight_log',
    snapshot: 'weight_log',
    pass: 'parents',
    payload: (record) => {
      const log = record as WeightLogModel;
      return { date: log.logDate, weightKg: log.weightKg, waistCm: log.waistCm ?? null };
    },
    fill: (record, row) => {
      const log = record as WeightLogModel;
      const from = row as unknown as WeightLog;
      log.logDate = from.date;
      log.weightKg = from.weightKg;
      log.waistCm = from.waistCm ?? null;
    },
  },
  {
    // After its person and the note, dream or event it points at.
    table: 'mentions',
    entityType: 'mention',
    snapshot: 'mention',
    pass: 'children',
    payload: (record) => {
      const mention = record as MentionModel;
      return { personId: mention.personId, entryType: mention.entryType, entryId: mention.entryId };
    },
    fill: (record, row) => {
      const mention = record as MentionModel;
      const from = row as unknown as Mention;
      mention.personId = from.personId;
      mention.entryType = from.entryType;
      mention.entryId = from.entryId;
    },
    naturalKey: {
      local: (record) => {
        const mention = record as MentionModel;
        return `${mention.personId}:${mention.entryType}:${mention.entryId}`;
      },
      remote: (row) => {
        const mention = row as unknown as Mention;
        return `${mention.personId}:${mention.entryType}:${mention.entryId}`;
      },
    },
  },
  {
    // Pull-only: health-sync.ts writes it from Health Connect.
    table: 'daily_activities',
    snapshot: 'daily_activity',
    pass: 'parents',
    localWins: true,
    payload: () => ({}),
    fill: (record, row) => {
      const day = record as DailyActivityModel;
      const from = row as unknown as DailyActivityRow;
      day.date = from.date;
      day.steps = from.steps;
      day.activeKcal = from.activeKcal;
      day.totalKcal = from.totalKcal;
      day.restingHeartRate = from.restingHeartRate;
      day.sleepMinutes = from.sleepMinutes;
      day.distanceM = from.distanceM ?? null;
      day.elevationM = from.elevationM ?? null;
      day.deepSleepMinutes = from.deepSleepMinutes ?? null;
      day.remSleepMinutes = from.remSleepMinutes ?? null;
      day.lightSleepMinutes = from.lightSleepMinutes ?? null;
      day.awakeMinutes = from.awakeMinutes ?? null;
      day.spo2Avg = from.spo2Avg ?? null;
      day.spo2Min = from.spo2Min ?? null;
    },
    naturalKey: {
      local: (record) => (record as DailyActivityModel).date,
      remote: (row) => (row as unknown as DailyActivityRow).date,
    },
  },
  {
    // Pull-only too (Mel, 2026-09-30): the watch's own workouts, read on the
    // phone and pushed with its days; a new phone gets them (routes too) back.
    table: 'watch_sessions',
    snapshot: 'watch_session',
    pass: 'parents',
    localWins: true,
    payload: () => ({}),
    fill: (record, row) => {
      const session = record as WatchSessionModel;
      const from = row as unknown as WatchSession;
      session.date = from.date;
      session.startAt = new Date(from.startAt);
      session.endAt = new Date(from.endAt);
      session.kind = from.kind;
      session.exerciseType = from.exerciseType;
      session.title = from.title;
      session.source = from.source;
      session.avgHeartRate = from.avgHeartRate;
      session.maxHeartRate = from.maxHeartRate;
      session.distanceM = from.distanceM;
      session.elevationM = from.elevationM;
      session.activeKcal = from.activeKcal;
      session.steps = from.steps;
      session.linkedWorkoutId = from.linkedWorkoutId;
      session.routeJson = from.route ? JSON.stringify(from.route) : null;
      session.routePushed = from.route !== null;
    },
  },
  {
    // After the socle or task it keeps.
    table: 'prune_keeps',
    entityType: 'prune_keep',
    snapshot: 'prune_keep',
    pass: 'children',
    payload: (record) => {
      const keep = record as PruneKeepModel;
      return { entityType: keep.entityType, entityId: keep.entityId, until: keep.until.toISOString() };
    },
    fill: (record, row) => {
      const keep = record as PruneKeepModel;
      const from = row as unknown as { entityType: 'socle' | 'task'; entityId: string; until: string };
      keep.entityType = from.entityType;
      keep.entityId = from.entityId;
      keep.until = new Date(from.until);
    },
    naturalKey: {
      local: (record) => `${(record as PruneKeepModel).entityType}:${(record as PruneKeepModel).entityId}`,
      remote: (row) => {
        const from = row as unknown as { entityType: string; entityId: string };
        return `${from.entityType}:${from.entityId}`;
      },
    },
  },
  {
    // Pull-only: written by the PC (Gemini), read here.
    table: 'retreats',
    snapshot: 'retreat',
    pass: 'parents',
    payload: () => ({}),
    fill: (record, row) => {
      const retreat = record as RetreatModel;
      const from = row as unknown as Retreat;
      retreat.month = from.month;
      retreat.content = from;
    },
  },
  {
    // Mel, 2026-10-04 — the evening's felt energy, one per day.
    table: 'energy_ratings',
    entityType: 'energy_rating',
    snapshot: 'energy_rating',
    pass: 'parents',
    payload: (record) => {
      const rating = record as EnergyRatingModel;
      return { date: rating.date, rating: rating.rating, forecast: rating.forecast ?? null };
    },
    fill: (record, row) => {
      const rating = record as EnergyRatingModel;
      const from = row as unknown as EnergyRating;
      rating.date = from.date;
      rating.rating = from.rating;
      rating.forecast = from.forecast;
    },
    naturalKey: {
      local: (record) => (record as EnergyRatingModel).date,
      remote: (row) => (row as unknown as EnergyRating).date,
    },
  },
  {
    // Mel, 2026-10-06 — the journal, one page a day.
    table: 'journal_entries',
    entityType: 'journal_entry',
    snapshot: 'journal_entry',
    pass: 'parents',
    payload: (record) => {
      const page = record as JournalEntryModel;
      return { date: page.date, mood: page.mood ?? null, answers: page.answers ?? null, content: page.content ?? '' };
    },
    fill: (record, row) => {
      const page = record as JournalEntryModel;
      const from = row as unknown as JournalEntry;
      page.date = from.date;
      page.mood = from.mood;
      page.answers = sanitizeAnswers(from.answers);
      page.content = from.content ?? '';
    },
    naturalKey: {
      local: (record) => (record as JournalEntryModel).date,
      remote: (row) => (row as unknown as JournalEntry).date,
    },
  },
  {
    // Story 31.1 — the journey's ledger: one row per earned action. A row
    // earned on another phone under another id for the same action is skipped.
    table: 'xp_events',
    entityType: 'xp_event',
    snapshot: 'xp_event',
    pass: 'parents',
    payload: (record) => {
      const gain = record as XpEventModel;
      return {
        day: gain.day,
        ring: gain.ring,
        source: gain.source,
        sourceId: gain.sourceId,
        amount: gain.amount,
        proof: gain.proof,
        rulesVersion: gain.rulesVersion,
        legacy: gain.legacy,
        bonusPct: gain.bonusPct,
      };
    },
    fill: (record, row) => {
      const gain = record as XpEventModel;
      const from = row as unknown as XpEvent;
      gain.day = from.day;
      gain.ring = from.ring;
      gain.source = from.source;
      gain.sourceId = from.sourceId;
      gain.amount = from.amount;
      gain.proof = from.proof;
      gain.rulesVersion = from.rulesVersion;
      gain.legacy = from.legacy;
      gain.bonusPct = from.bonusPct ?? 0;
    },
    naturalKey: {
      local: (record) => `${(record as XpEventModel).source}:${(record as XpEventModel).sourceId}`,
      remote: (row) => `${(row as unknown as XpEvent).source}:${(row as unknown as XpEvent).sourceId}`,
    },
  },
  {
    // Story 31.4 — the week's accepted quest: one per Monday. A row accepted on
    // another phone under another id for the same week is skipped.
    table: 'weekly_quests',
    entityType: 'weekly_quest',
    snapshot: 'weekly_quest',
    pass: 'parents',
    payload: (record) => {
      const quest = record as WeeklyQuestModel;
      return {
        weekStart: quest.weekStart,
        goals: quest.goalList,
        status: quest.status,
        bonusXp: quest.bonusXp,
        resolvedAt: quest.resolvedAt ? quest.resolvedAt.toISOString() : null,
      };
    },
    fill: (record, row) => {
      const quest = record as WeeklyQuestModel;
      const from = row as unknown as WeeklyQuest;
      quest.weekStart = from.weekStart;
      quest.goals = JSON.stringify(from.goals ?? []);
      quest.status = from.status;
      quest.bonusXp = from.bonusXp ?? 0;
      quest.resolvedAt = from.resolvedAt ? new Date(from.resolvedAt) : null;
    },
    naturalKey: {
      local: (record) => (record as WeeklyQuestModel).weekStart,
      remote: (row) => (row as unknown as WeeklyQuest).weekStart,
    },
  },
  {
    // Story 31.5 — the week's chapter: one per Monday, written once. A chapter
    // written on another phone under another id for the same week is skipped.
    table: 'chapters',
    entityType: 'chapter',
    snapshot: 'chapter',
    pass: 'parents',
    payload: (record) => {
      const chapter = record as ChapterModel;
      return {
        weekStart: chapter.weekStart,
        text: chapter.text,
        origin: chapter.origin,
        regionId: chapter.regionId,
        facts: chapter.factsObject,
      };
    },
    fill: (record, row) => {
      const chapter = record as ChapterModel;
      const from = row as unknown as Chapter;
      chapter.weekStart = from.weekStart;
      chapter.text = from.text;
      chapter.origin = from.origin;
      chapter.regionId = from.regionId;
      chapter.facts = JSON.stringify(from.facts ?? {});
    },
    naturalKey: {
      local: (record) => (record as ChapterModel).weekStart,
      remote: (row) => (row as unknown as Chapter).weekStart,
    },
  },
  {
    table: 'habit_logs',
    entityType: 'habit_log',
    snapshot: 'habit_log',
    pass: 'children',
    payload: (record) => {
      const log = record as HabitLogModel;
      return { habitId: log.habitId, date: log.date, completed: log.completed };
    },
    fill: (record, row) => {
      const log = record as HabitLogModel;
      const from = row as SnapshotHabitLog;
      log.habitId = from.habitId;
      log.date = from.date;
      log.completed = from.completed;
    },
    naturalKey: {
      local: (record) => `${(record as HabitLogModel).habitId}:${(record as HabitLogModel).date}`,
      remote: (row) => `${(row as SnapshotHabitLog).habitId}:${(row as SnapshotHabitLog).date}`,
    },
  },
  {
    table: 'event_completions',
    entityType: 'event_completion',
    snapshot: 'event_completion',
    pass: 'children',
    // A delete carries its (event, day) too: the server may know it by another id.
    payload: (record) => {
      const completion = record as EventCompletionModel;
      return { eventId: completion.eventId, date: completion.date };
    },
    fill: (record, row) => {
      const completion = record as EventCompletionModel;
      const from = row as SnapshotEventCompletion;
      completion.eventId = from.eventId;
      completion.date = from.date;
    },
    naturalKey: {
      local: (record) => `${(record as EventCompletionModel).eventId}:${(record as EventCompletionModel).date}`,
      remote: (row) => `${(row as SnapshotEventCompletion).eventId}:${(row as SnapshotEventCompletion).date}`,
    },
  },
];

export interface PlannedLocalOperation {
  operation: SyncOperation;
  record: LocalSyncRecord;
  // The key sent: an edit made while the request is in flight changes it,
  // and that newer state must stay pending.
  key: string;
  isDelete: boolean;
  afterSuccess?: (record: Model) => Promise<void>;
}

// A row's last change: updated_at, or created_at on rows from before a
// table had one (WatermelonDB gave them 0).
function changedAt(record: LocalSyncRecord): Date {
  return record.updatedAt && record.updatedAt.getTime() > 0 ? record.updatedAt : record.createdAt;
}

// Pending rows of one pass (grouped by table) as ordered operations —
// upserts in declaration order, deletes in reverse (children first). A row
// whose payload can't be built (a voice note's audio gone) is skipped, not
// the whole pass.
export async function planLocalOperations(
  pass: Pass,
  pendingByTable: ReadonlyMap<LocalTable, LocalSyncRecord[]>,
): Promise<PlannedLocalOperation[]> {
  const upserts: PlannedLocalOperation[] = [];
  const deletes: PlannedLocalOperation[] = [];
  for (const spec of TABLES.filter((candidate) => candidate.pass === pass)) {
    const entityType = spec.entityType;
    if (!entityType) continue;
    for (const record of pendingByTable.get(spec.table) ?? []) {
      const key = record.syncKey || record.id;
      const isDelete = record.deleted === true;
      let payload: Record<string, unknown>;
      try {
        payload = await spec.payload(record);
      } catch (err) {
        console.warn(`Local sync: no payload for ${spec.table} ${record.id}`, err);
        continue;
      }
      (isDelete ? deletes : upserts).push({
        operation: {
          idempotencyKey: key,
          operationType: isDelete ? 'delete' : 'create',
          entityType,
          entityId: record.id,
          payload,
          clientTimestamp: changedAt(record).toISOString(),
        },
        record,
        key,
        isDelete,
        afterSuccess: spec.afterSuccess,
      });
    }
  }
  return [...upserts, ...deletes.reverse()];
}

export async function pendingLocalRecords(pass: Pass): Promise<Map<LocalTable, LocalSyncRecord[]>> {
  const result = new Map<LocalTable, LocalSyncRecord[]>();
  for (const spec of TABLES.filter((candidate) => candidate.pass === pass)) {
    result.set(
      spec.table,
      await database.get<LocalSyncRecord>(spec.table).query(Q.where('pending_sync', true)).fetch(),
    );
  }
  return result;
}

function isDestroyed(record: Model): boolean {
  return (record._raw as { _status?: string })._status === 'deleted' || record._preparedState === 'destroyPermanently';
}

// Must run inside database.write (sync-executor.ts::runSync).
export async function applyLocalSuccess(planned: PlannedLocalOperation): Promise<void> {
  const { record } = planned;
  if (isDestroyed(record)) return;
  if (planned.isDelete) {
    // Brought back while its deletion was on the way (an XP event revived by the
    // scanner): it stays, pending, for the next push.
    if (record.deleted !== true) return;
    await record.destroyPermanently();
    return;
  }
  if ((record.syncKey || record.id) !== planned.key) return;
  await record.update((r) => {
    r.pendingSync = false;
  });
  // Best effort, after the row is marked: a file error must not undo it.
  await planned.afterSuccess?.(record).catch(() => undefined);
}

// The pull: every local-first table from one snapshot, written in one batch
// (a failed pull leaves the tables untouched). Pending checks happen inside
// the writer on rows read there, as training-hydration.ts does.
export async function hydrateLocal(): Promise<void> {
  if (!canReachPc()) return;
  const snapshot = await syncApi.snapshot(TABLES.map((spec) => spec.snapshot));
  let ledgerPulled = false;
  await database.write(async () => {
    // Mel, 2026-10-12: the copies a note sorted here made, kept until it reaches the PC.
    const kept = await sortProtectedIds();
    // One batch per table: a table that fails is left as it was and the
    // others still land (a new phone must not stay empty over one row).
    for (const spec of TABLES) {
      const rows = (snapshot[spec.snapshot] ?? null) as SnapshotRow[] | null;
      // A table the server didn't send (older server): leave it as it is.
      if (rows === null) continue;
      try {
        const batch = await pullTable(spec, rows, kept);
        if (batch.length > 0) await database.batch(...batch);
        if (spec.table === 'xp_events') ledgerPulled = true;
      } catch (err) {
        console.warn(`Local-first pull: ${spec.table} left as it was`, err);
      }
    }
  });
  // Story 31.1: from now on the journey's scanner may run (not before: it would
  // take a new phone's whole history for a first scan).
  if (ledgerPulled) await markLedgerHydrated().catch(() => undefined);
}

async function pullTable(spec: TableSpec, rows: SnapshotRow[], kept: ReadonlySet<string>): Promise<Model[]> {
  const locals = await database.get<LocalSyncRecord>(spec.table).query().fetch();
  const byId = new Map(locals.map((record) => [record.id, record]));
  const pendingKeys = new Set(
    spec.naturalKey
      ? locals.filter((record) => record.pendingSync).map((record) => spec.naturalKey!.local(record))
      : [],
  );
  // A pull-only table is the phone's own reading (the watch): the server only
  // fills the days the phone doesn't have (a new phone) and nothing is pruned.
  const pullOnly = spec.localWins === true;
  const localKeys = new Set(pullOnly && spec.naturalKey ? locals.map((record) => spec.naturalKey!.local(record)) : []);
  const seen = new Set<string>();
  const batch: Model[] = [];
  for (const row of rows) {
    seen.add(row.id);
    const existing = byId.get(row.id);
    if (existing?.pendingSync) continue;
    if (!existing && spec.naturalKey && pendingKeys.has(spec.naturalKey.remote(row))) continue;
    if (pullOnly && (existing || (spec.naturalKey && localKeys.has(spec.naturalKey.remote(row))))) continue;
    const at = Date.parse(row.updatedAt ?? row.createdAt ?? '') || Date.now();
    const fill = (record: LocalSyncRecord): void => {
      spec.fill(record, row);
      record.updatedAt = new Date(at);
      record.pendingSync = false;
      record.deleted = false;
    };
    // A row the phone can't fill (an unexpected shape) is skipped, not the table.
    try {
      if (existing) {
        batch.push(existing.prepareUpdate(fill));
      } else {
        batch.push(
          database.get<LocalSyncRecord>(spec.table).prepareCreate((record) => {
            record._raw.id = row.id;
            (record._raw as unknown as Record<string, unknown>).created_at = Date.parse(row.createdAt ?? '') || at;
            record.syncKey = '';
            fill(record);
          }),
        );
      }
    } catch (err) {
      console.warn(`Local-first pull: ${spec.table} ${row.id} skipped`, err);
    }
  }
  if (!pullOnly) {
    for (const record of locals) {
      if (!record.pendingSync && !seen.has(record.id) && !kept.has(record.id)) {
        batch.push(record.prepareDestroyPermanently());
      }
    }
  }
  return batch;
}

// Unsent rows of every local-first table (the sync dot's count).
export async function pendingLocalCount(): Promise<number> {
  let total = 0;
  for (const spec of TABLES) {
    total += await database.get<LocalSyncRecord>(spec.table).query(Q.where('pending_sync', true)).fetchCount();
  }
  return total;
}
