import { Q, type Model } from '@nozbe/watermelondb';
import {
  DEFAULT_STEPS_GOAL,
  adventureAsOf,
  raiseLevelMark,
  raiseRelicMark,
  refugeState,
  relicsAsOf,
  EQUIPMENT_SLOTS,
  SLOT_RING,
  comfortOf,
  equipSourceId,
  gearNames,
  intentSourceId,
  intentionOf,
  lockedItems,
  mapState,
  mondayOf,
  ownedItemsAsOf,
  parseEquipSourceId,
  parseIntentSourceId,
  planEquip,
  raiseEquipmentMark,
  recentlyGained,
  sharpness,
  wornFrom,
  type BuildingState,
  type Comfort,
  type EquipEntry,
  type EquipmentMark,
  type EquipmentSlot,
  type IntentEntry,
  type ItemDef,
  type OwnedItem,
  type Relic,
  type Sharpness,
  type XpMarkSource,
  effectiveRestDays,
  streakAtEndOfDay,
  type AdventureProgress,
  questWeekEnd,
  type Adventure,
  type ChapterBasis,
  YESTERDAY_SOURCE,
  YESTERDAY_RING,
  compareYesterday,
  yesterdayEventAmount,
  isBonusSource,
  intentionRing,
  type YesterdayComparison,
  XP_PROOFS,
  XP_RULES_VERSION,
  bonusForNew,
  dayTotals,
  eventRaw,
  isMarkSource,
  plannedRestDays,
  rebirthStatus,
  restDaysToStart,
  restQuota,
  upcomingRestDays,
  streakState,
  weeklyRegularity,
  capDay,
  grantLate,
  levelUps,
  cycleGains,
  heritageEclats,
  isLegacyGain,
  keepsGranted,
  sourceKey,
  limitCounts,
  scanKind,
  photoProof,
  stepsGoalReached,
  xpEntryPlan,
  quizPassed,
  sectionMode,
  summarizeXp,
  xpFor,
  xpRingOf,
  type RebirthStatus,
  type RestQuota,
  type RingWeek,
  type StreakInput,
  type StreakState,
  type XpProof,
  XP_RINGS,
  type XpRing,
  type XpSource,
  type XpSummary,
} from '@nexus/types';
import { database } from './database';
import { newId } from './id';
import { localDayKey } from '../lib/format';
import * as trainingRepo from './training-repo';
import { listOccurrencesBetween } from './events-repo';
import { lessonStore } from '../lib/lesson-store';
import type { XpEventModel } from './models/XpEventModel';
import type { WorkoutLogModel } from './models/WorkoutLogModel';
import type { WorkoutExerciseModel } from './models/WorkoutExerciseModel';
import type { WorkoutSetModel } from './models/WorkoutSetModel';
import type { WatchSessionModel } from './models/WatchSessionModel';
import type { HabitLogModel } from './models/HabitLogModel';
import type { LessonReadModel } from './models/LessonReadModel';
import type { ExamenLogModel } from './models/ExamenLogModel';
import type { TaskModel } from './models/TaskModel';
import type { BattleModel } from './models/BattleModel';
import type { MealEntryModel } from './models/MealEntryModel';
import type { WeightLogModel } from './models/WeightLogModel';
import type { WeightPhotoModel } from './models/WeightPhotoModel';
import type { DailyActivityModel } from './models/DailyActivityModel';
import type { NoteModel } from './models/NoteModel';
import type { DreamModel } from './models/DreamModel';
import type { JournalEntryModel } from './models/JournalEntryModel';
import type { PersonModel } from './models/PersonModel';
import type { CardModel } from './models/CardModel';
import type { RetreatModel } from './models/RetreatModel';
import { readProfile } from './profile-store';
import { questOutcomeOfWeek, resolveQuests } from './xp-quest-repo';

// Story 31.1 — the journey's scanner. It reads what the phone already stores
// (sessions, habit ticks, lessons, the evening review, battle steps) and
// writes the XpEvents that are missing; the key of an event is
// (source, sourceId), so running it twice, or over all the history, gives the
// same ledger. The sync engine sends the events (local-sync.ts, 'xp_event').
// Levels, titles and totals are derived from the events, never stored.
// The numbers are in @nexus/types xp-rules.ts.

const alive = Q.where('deleted', Q.notEq(true));

// An action that earns XP, before the ledger decides what is granted.
interface Candidate {
  source: XpSource;
  sourceId: string;
  day: string;
  proof: XpProof;
  // When it happened: events of a day are granted in this order (the cap).
  at: number;
  // The session an action belongs to (a record), for the count limit.
  group?: string;
}

const keyOf = (source: string, sourceId: string): string => `${source}\u0000${sourceId}`;

// ---------------------------------------------------------------- sources

// What one source gives a scan: the actions that count now, and every row it
// looked at (counting or not). An event is removed only for a row that was
// looked at and does not count any more (deleted, unticked, no longer won):
// a row that is simply absent (older than the snapshot's window, destroyed
// once its deletion was sent) never takes its XP away.
interface Read {
  list: Candidate[];
  seen: string[];
}

// Which part of the history a scan reads. `null`: all of it (the first scan).
interface Window {
  sinceDay: string;
  sinceMs: number;
}

const dayWhere = (win: Window | null) => (win ? [Q.where('date', Q.gte(win.sinceDay))] : []);
const updatedWhere = (win: Window | null) => (win ? [Q.where('updated_at', Q.gte(win.sinceMs))] : []);

// A finished session with at least one set done outside the warm-up and the
// stretches (those are part of the session, never a gain on their own).
// Measured when the watch's own recording is linked to it or its heart rate
// was read; the phone's stored data only, Health Connect is not read here.
interface SessionRead extends Read {
  // The finished sessions that count, with their exercises (for the records).
  counted: Array<{ id: string; at: number; updatedAt: number; exerciseIds: string[] }>;
  // Every session looked at.
  logIds: Set<string>;
}

async function sessionRead(win: Window | null): Promise<SessionRead> {
  const logs = await database
    .get<WorkoutLogModel>('workout_logs')
    .query(...dayWhere(win))
    .fetch();
  if (logs.length === 0) return { list: [], seen: [], counted: [], logIds: new Set() };
  const inWindow = win ? [Q.where('workout_log_id', Q.oneOf(logs.map((log) => log.id)))] : [];
  const exercises = await database
    .get<WorkoutExerciseModel>('workout_exercises')
    .query(alive, ...inWindow)
    .fetch();
  const [doneSets, watch] = await Promise.all([
    database
      .get<WorkoutSetModel>('workout_sets')
      .query(
        alive,
        Q.where('completed_at', Q.notEq(null)),
        ...(win ? [Q.where('workout_exercise_id', Q.oneOf(exercises.map((exercise) => exercise.id)))] : []),
      )
      .fetch(),
    database
      .get<WatchSessionModel>('watch_sessions')
      .query(alive, Q.where('linked_workout_id', win ? Q.oneOf(logs.map((log) => log.id)) : Q.notEq(null)))
      .fetch(),
  ]);
  const withSets = new Set(doneSets.map((set) => set.workoutExerciseId));
  const trained = new Set(
    exercises
      .filter((exercise) => sectionMode(exercise.section) !== 'list' && withSets.has(exercise.id))
      .map((exercise) => exercise.workoutLogId),
  );
  const watched = new Set(watch.map((session) => session.linkedWorkoutId));
  const list = logs
    .filter((log) => log.deleted !== true && log.endedAt !== null && trained.has(log.id))
    .map((log) => ({
      source: 'workout' as const,
      sourceId: log.id,
      day: log.date,
      proof: (watched.has(log.id) || log.avgHeartRate !== null ? 'measured' : 'declared') as XpProof,
      at: (log.endedAt ?? log.createdAt).getTime(),
    }));
  const counting = new Set(list.map((candidate) => candidate.sourceId));
  const counted = logs
    .filter((log) => counting.has(log.id))
    .map((log) => ({
      id: log.id,
      at: (log.endedAt ?? log.createdAt).getTime(),
      updatedAt: log.updatedAt.getTime(),
      exerciseIds: [
        ...new Set(
          exercises
            .filter(
              (exercise) =>
                exercise.workoutLogId === log.id &&
                sectionMode(exercise.section) !== 'list' &&
                withSets.has(exercise.id),
            )
            .map((exercise) => exercise.exerciseId),
        ),
      ],
    }));
  return {
    list,
    seen: logs.map((log) => keyOf('workout', log.id)),
    counted,
    logIds: new Set(logs.map((log) => log.id)),
  };
}

// A record (not a victory) in a counted session: one bonus per exercise, at most
// 3 a session (xp-rules). Computed from the phone's own history, like the recap.
// A session that no longer counts takes its records with it: their keys are
// marked as looked at, so the scan removes them.
async function recordRead(sessions: SessionRead, existing: readonly XpEventModel[], win: Window | null): Promise<Read> {
  const list: Candidate[] = [];
  const seen: string[] = [];
  // Only sessions that are new or changed are worked out again: a windowed scan
  // skips a session that already has a record event and was not touched inside
  // the window. A full read (first scan, rescan) works out every session.
  const withEvent = new Set(
    existing.filter((event) => event.source === 'record').map((event) => event.sourceId.split(':')[0]),
  );
  const todo = sessions.counted.filter(
    (session) => !win || !withEvent.has(session.id) || session.updatedAt >= win.sinceMs,
  );
  const todoIds = new Set(todo.map((session) => session.id));
  // The record events of every session this scan looked at (and did not skip)
  // are looked at too: an exercise removed or sets unticked takes its event away.
  for (const event of existing) {
    if (event.source !== 'record') continue;
    const [logId] = event.sourceId.split(':');
    if (!logId || !sessions.logIds.has(logId)) continue;
    const skipped = sessions.counted.some((session) => session.id === logId) && !todoIds.has(logId);
    if (!skipped) seen.push(keyOf('record', event.sourceId));
  }
  if (todo.length === 0) return { list, seen };
  // Loaded here, not at the top: exercise-insights reads training-repo, which
  // reads this file (a cycle at load time).
  const { recordIn } = await import('../lib/exercise-insights');
  const histories = new Map<string, Awaited<ReturnType<typeof trainingRepo.exerciseHistory>>>();
  for (const session of todo) {
    for (const exerciseId of session.exerciseIds) {
      let history = histories.get(exerciseId);
      if (!history) {
        history = await trainingRepo.exerciseHistory(exerciseId);
        histories.set(exerciseId, history);
      }
      if (!history.exercise) continue;
      const sourceId = `${session.id}:${exerciseId}`;
      seen.push(keyOf('record', sourceId));
      if (!recordIn(history.exercise, history.sessions, session.id)) continue;
      const day = history.sessions.find((one) => one.workoutId === session.id)?.date;
      if (!day) continue;
      list.push({ source: 'record', sourceId, day, proof: 'declared', at: session.at, group: session.id });
    }
  }
  return { list, seen };
}

async function habitRead(win: Window | null): Promise<Read> {
  const logs = await database
    .get<HabitLogModel>('habit_logs')
    .query(...dayWhere(win))
    .fetch();
  const list = logs
    .filter((log) => log.deleted !== true && log.completed)
    .map((log) => ({
      source: 'habit' as const,
      sourceId: log.id,
      day: log.date,
      proof: 'declared' as const,
      at: log.createdAt.getTime(),
    }));
  return { list, seen: logs.map((log) => keyOf('habit', log.id)) };
}

async function examenRead(win: Window | null): Promise<Read> {
  const logs = await database
    .get<ExamenLogModel>('examen_logs')
    .query(...dayWhere(win))
    .fetch();
  const list = logs
    .filter((log) => log.deleted !== true)
    .map((log) => ({
      source: 'examen' as const,
      sourceId: log.id,
      day: log.date,
      proof: 'declared' as const,
      at: log.createdAt.getTime(),
    }));
  return { list, seen: logs.map((log) => keyOf('examen', log.id)) };
}

// A lesson read, and the quiz passed at its end. The read queue empties itself
// once the PC has it (lesson_reads is a queue), so the history comes from the
// lessons the phone keeps (their read date) and the queue adds what is not
// there yet. Their events are never removed with their source.
async function lessonCandidates(): Promise<Candidate[]> {
  const reads = await database.get<LessonReadModel>('lesson_reads').query(alive).fetch();
  const kept = (await lessonStore.readLessons().catch(() => null)) ?? [];
  const lessons = new Map<string, Candidate>();
  const add = (lessonId: string, at: number): void => {
    const known = lessons.get(lessonId);
    if (known && known.at <= at) return;
    lessons.set(lessonId, {
      source: 'lesson',
      sourceId: lessonId,
      day: localDayKey(new Date(at)),
      proof: 'declared',
      at,
    });
  };
  for (const lesson of kept) {
    const at = lesson.readAt ? Date.parse(lesson.readAt) : NaN;
    if (!Number.isNaN(at)) add(lesson.id, at);
  }
  const quizzes = new Map<string, Candidate>();
  for (const read of reads) {
    const at = read.createdAt.getTime();
    add(read.lessonId, at);
    if (read.eveningRight !== null && read.eveningTotal !== null && quizPassed(read.eveningRight, read.eveningTotal)) {
      const known = quizzes.get(read.lessonId);
      if (!known || at < known.at) {
        quizzes.set(read.lessonId, {
          source: 'quiz',
          sourceId: read.lessonId,
          day: localDayKey(new Date(at)),
          proof: 'declared',
          at,
        });
      }
    }
  }
  return [...lessons.values(), ...quizzes.values()];
}

// A step of a battle done, and a battle won.
async function battleRead(win: Window | null): Promise<{ steps: Read; won: Read }> {
  const [tasks, battles] = await Promise.all([
    database
      .get<TaskModel>('tasks')
      .query(Q.where('battle_id', Q.notEq(null)), ...updatedWhere(win))
      .fetch(),
    database
      .get<BattleModel>('battles')
      .query(...updatedWhere(win))
      .fetch(),
  ]);
  const done = tasks.filter((task) => task.deleted !== true && task.doneAt);
  const won = battles.filter((battle) => battle.deleted !== true && battle.status === 'won');
  return {
    steps: {
      list: done.map((task) => ({
        source: 'battle_step' as const,
        sourceId: task.id,
        day: localDayKey(task.doneAt!),
        proof: 'declared' as const,
        at: task.doneAt!.getTime(),
      })),
      seen: tasks.map((task) => keyOf('battle_step', task.id)),
    },
    won: {
      list: won.map((battle) => {
        const at = (battle.finishedAt ?? battle.updatedAt).getTime();
        return {
          source: 'battle_won' as const,
          sourceId: battle.id,
          day: localDayKey(new Date(at)),
          proof: 'declared' as const,
          at,
        };
      }),
      seen: battles.map((battle) => keyOf('battle_won', battle.id)),
    },
  };
}

const createdWhere = (win: Window | null) => (win ? [Q.where('created_at', Q.gte(win.sinceMs))] : []);
const dayOfDate = (date: Date): string => localDayKey(date);

// A meal logged: backed when the AI estimated it from a photo. (A barcode scan
// leaves no mark on the meal, so it counts as declared; at most 3 a day.)
async function mealRead(win: Window | null): Promise<Read> {
  const rows = await database
    .get<MealEntryModel>('meal_entries')
    .query(...dayWhere(win))
    .fetch();
  const list = rows
    .filter((row) => row.deleted !== true)
    .map((row) => ({
      source: 'meal' as const,
      sourceId: row.id,
      day: row.date,
      proof: photoProof(row.estimated === true),
      at: mealTime(row),
    }));
  return { list, seen: rows.map((row) => keyOf('meal', row.id)) };
}

// When it was eaten ("HH:mm" on its day), else when it was written.
function mealTime(row: MealEntryModel): number {
  const match = row.time ? /^(\d{2}):(\d{2})$/.exec(row.time) : null;
  const [year, month, date] = row.date.split('-').map(Number);
  if (!match || !year || !month || !date) return row.createdAt.getTime();
  return new Date(year, month - 1, date, Number(match[1]), Number(match[2])).getTime();
}

// A weigh-in earns the same whatever the number; backed when a photo is attached
// (to it, or taken the same day). One a day counts.
async function weighInRead(win: Window | null): Promise<Read> {
  const [logs, photos] = await Promise.all([
    database
      .get<WeightLogModel>('weight_logs')
      .query(...dayWhere(win))
      .fetch(),
    database
      .get<WeightPhotoModel>('weight_photos')
      .query(Q.where('deleted', false), ...dayWhere(win))
      .fetch(),
  ]);
  const photoDays = new Set(photos.map((photo) => photo.date));
  const photoLogs = new Set(photos.map((photo) => photo.weightLogId).filter((id) => id !== null));
  const list = logs
    .filter((log) => log.deleted !== true)
    .map((log) => ({
      source: 'weigh_in' as const,
      sourceId: log.id,
      day: log.logDate,
      proof: photoProof(photoLogs.has(log.id) || photoDays.has(log.logDate)),
      at: log.createdAt.getTime(),
    }));
  return { list, seen: logs.map((log) => keyOf('weigh_in', log.id)) };
}

// The day's steps goal reached, from the steps the phone already stored (the
// sync of Health Connect wrote them; nothing is read again): measured.
async function stepsRead(win: Window | null): Promise<Read> {
  const [rows, profile] = await Promise.all([
    database
      .get<DailyActivityModel>('daily_activities')
      .query(...dayWhere(win))
      .fetch(),
    readProfile().catch(() => null),
  ]);
  const goal = profile?.personalInfo?.stepsGoal ?? DEFAULT_STEPS_GOAL;
  // One event per date (a day can hold several rows): the key is the date. Events
  // keyed by a row id (an older key) are looked at too, so they are removed and
  // the date's event takes over in the same pass, never paid twice.
  const best = new Map<string, DailyActivityModel>();
  for (const row of rows) {
    if (row.deleted === true || !stepsGoalReached(row.steps, goal)) continue;
    const known = best.get(row.date);
    if (!known || (row.steps ?? 0) > (known.steps ?? 0)) best.set(row.date, row);
  }
  const list = [...best.entries()].map(([date, row]) => ({
    source: 'steps' as const,
    sourceId: date,
    day: date,
    proof: 'measured' as const,
    at: row.createdAt.getTime(),
  }));
  const seen = [...rows.map((row) => keyOf('steps', row.id)), ...new Set(rows.map((row) => keyOf('steps', row.date)))];
  return { list, seen };
}

// Notes (at most 3 a day), dreams, journal entries: what was written (declared).
async function writingRead(win: Window | null): Promise<{ notes: Read; dreams: Read; journal: Read }> {
  const [notes, dreams, entries] = await Promise.all([
    database
      .get<NoteModel>('notes')
      .query(...createdWhere(win))
      .fetch(),
    database
      .get<DreamModel>('dreams')
      .query(...createdWhere(win))
      .fetch(),
    database
      .get<JournalEntryModel>('journal_entries')
      .query(...dayWhere(win))
      .fetch(),
  ]);
  return {
    notes: {
      list: notes
        // Notes the AI built from others (source ids) never take Mel's daily slots.
        .filter(
          (note) => note.deleted !== true && note.content.trim().length > 0 && (note.sourceIds?.length ?? 0) === 0,
        )
        .map((note) => ({
          source: 'note' as const,
          sourceId: note.id,
          day: dayOfDate(note.createdAt),
          proof: 'declared' as const,
          at: note.createdAt.getTime(),
        })),
      seen: notes.map((note) => keyOf('note', note.id)),
    },
    dreams: {
      list: dreams
        .filter((dream) => dream.deleted !== true && dream.narrative.trim().length > 0)
        .map((dream) => ({
          source: 'dream' as const,
          sourceId: dream.id,
          day: dayOfDate(dream.createdAt),
          proof: 'declared' as const,
          at: dream.createdAt.getTime(),
        })),
      seen: dreams.map((dream) => keyOf('dream', dream.id)),
    },
    journal: {
      list: entries
        .filter(
          (entry) => entry.deleted !== true && (entry.content.trim().length > 0 || (entry.answers?.length ?? 0) > 0),
        )
        .map((entry) => ({
          source: 'journal' as const,
          sourceId: entry.id,
          day: entry.date,
          proof: 'declared' as const,
          at: entry.createdAt.getTime(),
        })),
      seen: entries.map((entry) => keyOf('journal', entry.id)),
    },
  };
}

// Vent: a person added, and a source met (a card that names the book, the video
// or the school it came from; the first card of each source, by name).
async function ventRead(win: Window | null): Promise<{ people: Read; sources: Read }> {
  const [people, cards] = await Promise.all([
    database
      .get<PersonModel>('people')
      .query(...createdWhere(win))
      .fetch(),
    // Every card with a source, not only the recent ones: the first card of a
    // source is what dates it.
    database
      .get<CardModel>('cards')
      .query(Q.where('source', Q.notEq(null)))
      .fetch(),
  ]);
  const firsts = new Map<string, CardModel>();
  const seenSources = new Set<string>();
  for (const card of cards) {
    const name = card.source ? sourceKey(card.source) : '';
    if (!name) continue;
    seenSources.add(name);
    if (card.deleted === true) continue;
    const known = firsts.get(name);
    if (!known || card.createdAt < known.createdAt) firsts.set(name, card);
  }
  return {
    people: {
      list: people
        .filter((person) => person.deleted !== true)
        .map((person) => ({
          source: 'person' as const,
          sourceId: person.id,
          day: dayOfDate(person.createdAt),
          proof: 'declared' as const,
          at: person.createdAt.getTime(),
        })),
      seen: people.map((person) => keyOf('person', person.id)),
    },
    sources: {
      list: [...firsts.entries()].map(([name, card]) => ({
        source: 'source' as const,
        sourceId: name,
        day: dayOfDate(card.createdAt),
        proof: 'declared' as const,
        at: card.createdAt.getTime(),
      })),
      seen: [...seenSources].map((name) => keyOf('source', name)),
    },
  };
}

// The monthly retreat (Vide): the PC writes it and the phone pulls it; it earns
// once, on the day it arrived.
async function retreatRead(win: Window | null): Promise<Read> {
  const rows = await database
    .get<RetreatModel>('retreats')
    .query(...createdWhere(win))
    .fetch();
  return {
    list: rows
      .filter((row) => row.deleted !== true && row.content !== null)
      .map((row) => ({
        source: 'retreat' as const,
        sourceId: row.month,
        day: dayOfDate(row.createdAt),
        proof: 'declared' as const,
        at: row.createdAt.getTime(),
      })),
    seen: rows.map((row) => keyOf('retreat', row.month)),
  };
}

// ---------------------------------------------------------------- the scan

const PROOF_RANK: Record<XpProof, number> = Object.fromEntries(
  XP_PROOFS.map((proof, index) => [proof, index]),
) as Record<XpProof, number>;

// Sources whose events leave with their source.
const REMOVABLE: ReadonlySet<string> = new Set([
  'workout',
  'habit',
  'examen',
  'battle_step',
  'battle_won',
  'meal',
  'weigh_in',
  'steps',
  'record',
  'note',
  'dream',
  'journal',
  'person',
  'source',
  'retreat',
]);

// After the first scan, a scan reads the sources from this many days before
// the day of the last one (a tick or a session noted a little late).
const MARGIN_DAYS = 14;
const SCANNED_DAY = 'xp.scannedDay';
const HYDRATED = 'xp.hydrated';
const TRAINING_HYDRATED = 'xp.trainingHydrated';
// Bumped when a scan gains sources (31.2: meals, weigh-ins, steps…): a phone that
// already scanned reads all its history once more so the new sources are
// backfilled too (their old actions are "Héritage"). The full read happens once.
const FULL_SCAN_VERSION = '2';
const FULL_SCAN = 'xp.fullScanVersion';

function addDays(day: string, delta: number): string {
  const [year, month, date] = day.split('-').map(Number);
  return localDayKey(new Date(year!, month! - 1, date! + delta));
}

// The ledger is read from the PC once before any scan: a scan on a new phone
// that ran before that would take the whole history for a first one (and mark
// it "Héritage") and write over what the PC holds. hydrateLocal() calls this
// once the PC's ledger has landed; the flag lives in the phone's database, so a
// reinstall starts again.
export async function markLedgerHydrated(): Promise<void> {
  await database.localStorage.set(HYDRATED, '1');
}

// The sessions are read from the PC as well (a separate pull): a first scan
// before they landed would never see the older ones.
export async function markTrainingHydrated(): Promise<void> {
  await database.localStorage.set(TRAINING_HYDRATED, '1');
}

type Listener = () => void;
const listeners = new Set<Listener>();

// Called after a scan that changed the ledger (screens read it again).
export function onXpChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The programme's rest days between two days (the calendar's planned sessions,
// weekly rules expanded): a day without a session in a week that has some.
// A calendar error is not swallowed: the scanner then fails and leaves the day
// unscanned (a bonus worked out without the programme would be frozen too low).
async function plannedRestFor(from: string, to: string): Promise<Set<string>> {
  const occurrences = await listOccurrencesBetween(from, to);
  return plannedRestDays(
    occurrences.filter(({ event }) => event.kind === 'workout').map(({ date }) => date),
    from,
    to,
  );
}

// The marks kept in the ledger (Repos days, Renaissances) from the alive events.
function marksOf(events: readonly XpEventModel[]): {
  rests: string[];
  rebirths: Array<{ day: string; breakDay: string }>;
} {
  const marks = events.filter((event) => event.deleted !== true && isMarkSource(event.source));
  return {
    rests: marks.filter((event) => event.source === 'rest').map((event) => event.sourceId),
    rebirths: marks
      .filter((event) => event.source === 'rebirth')
      .map((event) => ({ day: event.day, breakDay: event.sourceId })),
  };
}

interface Member {
  key: string;
  event: XpEventModel | null;
  candidate: Candidate | null;
  proof: XpProof;
  raw: number;
  fixed: boolean;
  at: number | null;
  // The streak's bonus frozen into the event (a new event gets it here).
  bonusPct: number;
}

async function scanOnce(): Promise<number> {
  if ((await database.localStorage.get<string>(HYDRATED)) !== '1') return 0;
  if ((await database.localStorage.get<string>(TRAINING_HYDRATED)) !== '1') return 0;
  const scannedDay = (await database.localStorage.get<string>(SCANNED_DAY)) ?? null;
  const today = localDayKey();
  let win: Window | null = null;
  const storedVersion = (await database.localStorage.get<string>(FULL_SCAN)) ?? null;
  if (scannedDay && storedVersion === FULL_SCAN_VERSION) {
    const sinceDay = addDays(scannedDay, -MARGIN_DAYS);
    const [year, month, date] = sinceDay.split('-').map(Number);
    win = { sinceDay, sinceMs: new Date(year!, month! - 1, date!).getTime() };
  }

  const everyEvent = await database.get<XpEventModel>('xp_events').query().fetch();
  const [sessions, habits, examens, lessons, battles, meals, weighIns, steps, writing, vent, retreats] =
    await Promise.all([
      sessionRead(win),
      habitRead(win),
      examenRead(win),
      lessonCandidates(),
      battleRead(win),
      mealRead(win),
      weighInRead(win),
      stepsRead(win),
      writingRead(win),
      ventRead(win),
      retreatRead(win),
    ]);
  const records = await recordRead(
    sessions,
    everyEvent.filter((event) => event.deleted !== true),
    win,
  );
  // Alive events, and the deletions still waiting to be sent (an action ticked
  // again brings its own event back).
  const existing = everyEvent.filter((event) => event.deleted !== true);
  const tombstones = new Map(
    everyEvent
      .filter((event) => event.deleted === true)
      .map((event) => [keyOf(event.source, event.sourceId), event] as const),
  );
  const reads: Read[] = [
    sessions,
    habits,
    examens,
    battles.steps,
    battles.won,
    meals,
    weighIns,
    steps,
    records,
    writing.notes,
    writing.dreams,
    writing.journal,
    vent.people,
    vent.sources,
    retreats,
  ];
  // The count limits (3 meals and 3 notes a day, 3 records a session, one
  // weigh-in a day): an action over its limit is not a candidate, so its event,
  // if any, goes like one whose source went.
  const candidates = limitCounts([...reads.flatMap((read) => read.list), ...lessons]);
  const candidateByKey = new Map(
    candidates.map((candidate) => [keyOf(candidate.source, candidate.sourceId), candidate]),
  );
  const seen = new Set(reads.flatMap((read) => read.seen));

  const byKey = new Map(existing.map((event) => [keyOf(event.source, event.sourceId), event]));
  // The first scan over a phone with no ledger is the backfill: what it finds
  // from before today is "Héritage".
  const kind = scanKind(scannedDay, everyEvent.length > 0, storedVersion, FULL_SCAN_VERSION);
  const collection = database.get<XpEventModel>('xp_events');
  const batch: Model[] = [];
  const stamp = (record: XpEventModel): void => {
    record.syncKey = newId();
    record.pendingSync = true;
    record.updatedAt = new Date();
  };

  // 1. An event whose source is still there but no longer counts goes too (a
  // tombstone the engine sends).
  const removed = new Set<string>();
  for (const event of existing) {
    const key = keyOf(event.source, event.sourceId);
    if (!REMOVABLE.has(event.source) || !seen.has(key) || candidateByKey.has(key)) continue;
    removed.add(key);
    batch.push(
      event.prepareUpdate((record) => {
        record.deleted = true;
        stamp(record);
      }),
    );
  }

  // 2. What is new, and what is proven better since (the watch linked after
  // the session). Both touch a (day, ring) whose cap is then worked out again.
  const groupOf = (day: string, ring: string): string => `${day}\u0000${ring}`;
  const touched = new Set<string>();
  const upgraded = new Map<string, XpProof>();
  const fresh: Candidate[] = [];
  const revived = new Map<string, XpEventModel>();
  for (const candidate of candidates) {
    const key = keyOf(candidate.source, candidate.sourceId);
    const known = byKey.get(key);
    const tombstone = tombstones.get(key) ?? null;
    const plan = known ? 'keep' : xpEntryPlan(tombstone, candidate.day);
    if (plan === 'revive') {
      // Back under its own id: the deletion waiting to be sent is undone.
      revived.set(tombstone!.id, tombstone!);
      upgraded.set(tombstone!.id, candidate.proof);
      touched.add(groupOf(tombstone!.day, tombstone!.ring));
    } else if (plan === 'create') {
      fresh.push(candidate);
      touched.add(groupOf(candidate.day, xpRingOf(candidate.source)));
    } else if (known && !removed.has(key) && PROOF_RANK[candidate.proof] > PROOF_RANK[known.proof]) {
      upgraded.set(known.id, candidate.proof);
      touched.add(groupOf(known.day, known.ring));
    }
  }
  for (const event of existing) {
    if (removed.has(keyOf(event.source, event.sourceId))) touched.add(groupOf(event.day, event.ring));
  }

  // 3. Each touched (day, ring), from scratch: its actions in order of the
  // action, what is left under the cap to each. An event earned under older
  // rules keeps its amount and spends the cap first. When the time of one of
  // them is not known to this scan (its source is outside the window), the
  // others are only added after what is already granted.
  // Story 31.4: a quest bonus is exempt from the daily cap and never makes a day
  // count for the streak, so it stays out of the groups and the day totals.
  const live = [
    ...existing.filter((event) => !removed.has(keyOf(event.source, event.sourceId))),
    ...revived.values(),
  ].filter((event) => !isBonusSource(event.source));
  // Story 31.3: the streak's bonus of a day comes from the days BEFORE it, so the
  // touched days are worked out oldest first and each day's total is kept up to
  // date as its groups are settled. A bonus is frozen into a new event; nothing
  // already granted is ever rewritten by a later Repos, Renaissance or bonus.
  const dayXp = dayTotals(live.map((event) => ({ day: event.day, amount: event.amount })));
  const marks = marksOf(existing);
  const comfort = await comfortFor(existing, today);
  let plannedRest: Set<string> | null = null;
  const bonusCache = new Map<string, number>();
  const bonusOn = async (day: string): Promise<number> => {
    const known = bonusCache.get(day);
    if (known !== undefined) return known;
    if (!plannedRest) {
      const first = [...dayXp.keys(), ...marks.rests, today].sort()[0]!;
      plannedRest = await plannedRestFor(first, today);
    }
    const input: StreakInput = {
      dayXp,
      restDays: marks.rests,
      rebirths: marks.rebirths,
      plannedRest,
      rebirthCooldownDays: comfort.rebirthCooldownDays,
      today: day,
    };
    const bonus = streakState(input).bonusPct;
    bonusCache.set(day, bonus);
    return bonus;
  };
  for (const group of [...touched].sort()) {
    const members: Member[] = [];
    for (const event of live) {
      if (groupOf(event.day, event.ring) !== group) continue;
      const key = keyOf(event.source, event.sourceId);
      const proof = upgraded.get(event.id) ?? event.proof;
      const { raw, fixed } = eventRaw(event, proof);
      members.push({
        key,
        event,
        candidate: candidateByKey.get(key) ?? null,
        proof,
        raw,
        fixed,
        at: candidateByKey.get(key)?.at ?? null,
        bonusPct: event.rulesVersion >= 2 ? event.bonusPct : 0,
      });
    }
    for (const candidate of fresh) {
      if (groupOf(candidate.day, xpRingOf(candidate.source)) !== group) continue;
      const legacy = isLegacyGain(kind, candidate.day, today);
      const bonusPct = legacy ? 0 : bonusForNew(false, await bonusOn(candidate.day));
      members.push({
        key: keyOf(candidate.source, candidate.sourceId),
        event: null,
        candidate,
        proof: candidate.proof,
        raw: xpFor(candidate.source, candidate.proof, bonusPct),
        fixed: false,
        at: candidate.at,
        bonusPct,
      });
    }
    // A rescan keeps what was already granted (grantLate); a new old action only
    // shares what is left under the cap.
    const ordered = !keepsGranted(kind) && members.every((member) => member.fixed || member.at !== null);
    let granted: Map<string, number>;
    if (ordered) {
      granted = capDay(members.map((m) => ({ id: m.key, at: m.at ?? 0, raw: m.raw, fixed: m.fixed })));
    } else {
      // What is already granted stays; the changed (upgraded, brought back) and
      // new actions share what is left under the cap, in order of the action.
      let already = 0;
      const open: Array<{ id: string; at: number; raw: number }> = [];
      granted = new Map();
      for (const m of members) {
        if (m.event && !upgraded.has(m.event.id)) {
          granted.set(m.key, m.event.amount);
          already += m.event.amount;
        } else {
          open.push({ id: m.key, at: m.at ?? 0, raw: m.raw });
        }
      }
      grantLate(already, open).forEach((amount, id) => granted.set(id, amount));
    }
    const groupDay = group.split('\u0000')[0]!;
    for (const m of members) {
      const amount = granted.get(m.key) ?? 0;
      dayXp.set(groupDay, (dayXp.get(groupDay) ?? 0) + amount - (m.event?.amount ?? 0));
      if (m.event) {
        if (amount === m.event.amount && m.proof === m.event.proof && m.event.deleted !== true) continue;
        batch.push(
          m.event.prepareUpdate((record) => {
            record.deleted = false;
            record.proof = m.proof;
            record.amount = amount;
            if (m.proof !== m.event!.proof) record.rulesVersion = XP_RULES_VERSION;
            stamp(record);
          }),
        );
      } else {
        const candidate = m.candidate!;
        batch.push(
          collection.prepareCreate((record) => {
            record._raw.id = newId();
            record.day = candidate.day;
            record.ring = xpRingOf(candidate.source);
            record.source = candidate.source;
            record.sourceId = candidate.sourceId;
            record.amount = amount;
            record.proof = candidate.proof;
            record.rulesVersion = XP_RULES_VERSION;
            record.legacy = isLegacyGain(kind, candidate.day, today);
            record.bonusPct = m.bonusPct;
            record.deleted = false;
            stamp(record);
          }),
        );
      }
    }
  }

  if (batch.length > 0) {
    await database.write(async () => {
      await database.batch(...batch);
    });
  }
  await database.localStorage.set(SCANNED_DAY, today);
  await database.localStorage.set(FULL_SCAN, FULL_SCAN_VERSION);
  // Story 31.4: the quests whose week is over are resolved now that the ledger is up to date.
  const resolved = (await resolveQuests(today)) + (await grantYesterdayBonus(today));
  // Story 31.5: the chapter of the week that ended, in the background (never awaited).
  void import('./chapter-repo').then((module) => module.writeChapterIfDue()).catch(() => undefined);
  if (batch.length > 0 || resolved > 0) listeners.forEach((listener) => listener());
  return batch.length + resolved;
}

// Story 31.9 — yesterday's self. Beating yesterday's effort (no bonus counted, see
// xp-yesterday.ts) writes ONE bonus event for today: source `yesterday`, sourceId =
// the day, exempt from the daily cap. Idempotent and never lowered or removed.
const effortRowsOf = (alive: readonly XpEventModel[]) =>
  alive
    .filter((row) => !isMarkSource(row.source))
    .map((row) => ({
      day: row.day,
      ring: row.ring,
      source: row.source,
      amount: row.amount,
      bonusPct: row.bonusPct ?? 0,
      legacy: row.legacy,
    }));

async function grantYesterdayBonus(today: string): Promise<number> {
  const events = database.get<XpEventModel>('xp_events');
  const everyRow = await events.query().fetch();
  const alive = everyRow.filter((row) => row.deleted !== true);
  const comparison = compareYesterday({
    today,
    rows: effortRowsOf(alive),
    restDays: effectiveRestDays(marksOf(alive).rests),
  });
  const rows = everyRow.filter((row) => row.source === YESTERDAY_SOURCE && row.sourceId === today);
  const there = rows.find((row) => row.deleted !== true) ?? null;
  const amount = yesterdayEventAmount(there ? there.amount : null, comparison);
  if (amount === null) return 0;
  const tombstoned = rows.find((row) => row.deleted === true) ?? null;
  const stamp = (record: XpEventModel): void => {
    record.syncKey = newId();
    record.pendingSync = true;
    record.updatedAt = new Date();
  };
  await database.write(async () => {
    if (tombstoned) {
      await tombstoned.update((record) => {
        record.deleted = false;
        record.amount = amount;
        stamp(record);
      });
    } else {
      await events.create((record) => {
        record._raw.id = newId();
        record.day = today;
        record.ring = YESTERDAY_RING;
        record.source = YESTERDAY_SOURCE;
        record.sourceId = today;
        record.amount = amount;
        record.proof = 'declared';
        record.rulesVersion = XP_RULES_VERSION;
        record.legacy = false;
        record.bonusPct = 0;
        record.deleted = false;
        stamp(record);
      });
    }
  });
  return 1;
}

export interface YesterdayView extends YesterdayComparison {
  // Today's bonus is already in the ledger.
  granted: boolean;
}

let running: Promise<number> | null = null;
let again = false;

// Never throws, never runs twice at once: a call made during a scan asks for
// one more pass. Resolves with how many rows the passes wrote. Callers do not
// wait for it on a path the user waits on.
export function syncXp(): Promise<number> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    let written = 0;
    do {
      again = false;
      // A pass that throws changed nothing and left the scanned day as it was;
      // an extra pass asked for meanwhile still runs.
      try {
        written += await scanOnce();
      } catch (err) {
        console.warn('XP scan failed', err);
      }
    } while (again);
    running = null;
    return written;
  })();
  return running;
}

// ---------------------------------------------------------------- reading

export interface XpGain {
  id: string;
  day: string;
  ring: XpRing;
  source: string;
  sourceId: string;
  amount: number;
  proof: XpProof;
  legacy: boolean;
  // The streak's bonus (percent) frozen into this gain, 0 when none.
  bonusPct: number;
  createdAt: number;
  // The global level this gain reached, when it raised it.
  levelReached: number | null;
}

export interface Traveller {
  summary: XpSummary;
  // Newest first, without the Héritage and without gains of 0.
  recent: XpGain[];
  legacy: { count: number; amount: number };
  today: { amount: number; levelReached: number | null };
  // Story 31.3 — all derived from the ledger, never stored.
  streak: StreakState;
  // Repos: this month's quota, the days marked, and whether today is one.
  rest: { quota: RestQuota; days: string[]; today: boolean };
  rebirth: RebirthStatus;
  // Per ring: active days this week and weeks in a row with enough of them.
  regularity: Record<XpRing, RingWeek>;
  // Story 31.5 — the map: derived from the ledger (level, best streak, battles won), never stored.
  adventure: Adventure;
  // Story 31.6 — one building per ring (its level is the ring's) and the relics earned.
  refuge: BuildingState[];
  relics: Relic[];
  // Story 31.7 — the five slots, what is owned and locked, derived like the relics.
  equipment: EquipmentView;
  // Story 31.9 — today against yesterday, derived from the ledger.
  yesterday: YesterdayView;
  // Story 33.1 — the Éclats the Héritage converted (0 before it ran).
  heritageEclats: number;
}

// Story 33.1: the day the new curve arrives, the whole lifetime XP is converted once into
// Éclats and the game restarts at level 1. One `heritage` mark with a fixed sourceId (so a second
// phone's mark collapses on the server's natural key); its amount holds the lifetime XP converted
// (marks never count in sums). The Éclats follow from it, no extra table.
const HERITAGE_ID = 'v3';

export async function ensureHeritage(today: string = localDayKey()): Promise<void> {
  const collection = database.get<XpEventModel>('xp_events');
  // Check and write in one transaction: two refreshes never write two marks.
  const wrote = await database.write(async () => {
    const rows = await collection.query().fetch();
    if (rows.some((row) => row.source === 'heritage')) return false;
    const lifetime = rows
      .filter((row) => row.deleted !== true && !isMarkSource(row.source))
      .reduce((sum, row) => sum + row.amount, 0);
    await database.batch(
      markWrite(collection, undefined, { source: 'heritage', sourceId: HERITAGE_ID, day: today }, lifetime),
    );
    return true;
  });
  if (wrote) notify();
}

/** Éclats the Héritage gave (0 before it ran). */
export function heritageEclatsOf(rows: ReadonlyArray<{ source: string; amount: number; deleted?: boolean }>): number {
  const mark = rows.find((row) => row.source === 'heritage' && row.deleted !== true);
  return mark ? heritageEclats(mark.amount) : 0;
}

const RECENT_GAINS = 30;

// The ledger as the screens read it: derived on every read, nothing stored.
export async function readTraveller(today: string = localDayKey()): Promise<Traveller> {
  const allRows = await database.get<XpEventModel>('xp_events').query(alive).fetch();
  // The marks (Repos days, Renaissances) are not gains: they carry no XP.
  const rows = allRows.filter((row) => !isMarkSource(row.source));
  // Story 31.4 / 31.9: a quest or yesterday bonus is a gain, but not a day's activity (streak, regularity, Renaissance).
  const activityRows = rows.filter((row) => !isBonusSource(row.source));
  const marks = marksOf(allRows);
  // Story 31.7: what the worn items change (Repos days, Renaissance delay, the map).
  const comfort = await comfortFor(allRows, today);
  let streakInput: StreakInput;
  let planFailed = false;
  try {
    streakInput = await streakInputOf(activityRows, marks, today, undefined, comfort);
  } catch (err) {
    // Without the programme's rest days a streak could look broken: show none broken.
    console.warn('XP streak: the calendar could not be read', err);
    planFailed = true;
    streakInput = await streakInputOf(activityRows, marks, today, new Set(), comfort);
  }
  const ordered = rows
    .map((row) => ({
      id: row.id,
      day: row.day,
      ring: row.ring,
      source: row.source,
      sourceId: row.sourceId,
      amount: row.amount,
      proof: row.proof,
      legacy: row.legacy,
      bonusPct: row.bonusPct ?? 0,
      createdAt: row.createdAt.getTime(),
    }))
    // In order of earning (when it was written), not of the day it belongs to: a
    // gain added today for an earlier day still raises today's level.
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  // Story 33.1: the level of the game counts only what was earned after the Héritage mark.
  const cycleStart = allRows
    .filter((row) => row.source === 'heritage')
    .reduce<number | null>((latest, row) => Math.max(latest ?? 0, row.createdAt.getTime()), null);
  const reached = levelUps(cycleGains(ordered, cycleStart));
  const gains: XpGain[] = ordered.map((event) => ({ ...event, levelReached: reached.get(event.id) ?? null }));
  const heritage = gains.filter((gain) => gain.legacy);
  const todays = gains.filter((gain) => gain.day === today);
  const writtenToday = gains.filter((gain) => localDayKey(new Date(gain.createdAt)) === today);
  const adventure = withMapBonus(await readAdventure(rows.map(ledgerRow), streakInput, today), comfort);
  const summary = summarizeXp(cycleGains(gains, cycleStart));
  const relics = await readRelics(rows, streakInput, today);
  const refuge = await readRefuge(summarizeXp(gains)); // lifetime: the refuge stays through the Héritage
  const equipment = await readEquipment(allRows, rows, streakInput, comfort, today);
  const yesterday: YesterdayView = {
    ...compareYesterday({
      today,
      rows: effortRowsOf(allRows),
      restDays: effectiveRestDays(marks.rests),
    }),
    granted: allRows.some((row) => row.source === YESTERDAY_SOURCE && row.sourceId === today),
  };
  return {
    yesterday,
    summary,
    heritageEclats: heritageEclatsOf(allRows),
    recent: gains
      .filter((gain) => !gain.legacy && gain.amount > 0)
      .slice(-RECENT_GAINS)
      .reverse(),
    legacy: { count: heritage.length, amount: heritage.reduce((sum, gain) => sum + gain.amount, 0) },
    today: {
      amount: todays.reduce((sum, gain) => sum + gain.amount, 0),
      levelReached:
        writtenToday
          .map((gain) => gain.levelReached)
          .filter((level) => level !== null)
          .pop() ?? null,
    },
    streak: planFailed ? { ...streakState(streakInput), broken: null } : streakState(streakInput),
    rest: {
      quota: restQuota(marks.rests, today, comfort.restPerMonth),
      days: upcomingRestDays(marks.rests, today),
      today: marks.rests.includes(today),
    },
    rebirth: planFailed
      ? { ...rebirthStatus(streakInput, []), available: false, ready: false }
      : rebirthStatus(
          streakInput,
          activityRows.filter((row) => row.amount > 0).map((row) => ({ day: row.day, ring: row.ring })),
        ),
    regularity: weeklyRegularity(activityRows, today),
    adventure,
    refuge,
    relics,
    equipment,
  };
}

// The highest ring levels seen on this phone (not synced, only raised): a building
// never goes back when a source is deleted.
const REFUGE_MARK = 'xp.refugeMark';
async function readRefuge(summary: XpSummary): Promise<BuildingState[]> {
  let mark: Partial<Record<XpRing, number>> = {};
  try {
    const raw = await database.localStorage.get<string>(REFUGE_MARK);
    mark = raw ? (JSON.parse(raw) as Partial<Record<XpRing, number>>) : {};
  } catch {
    mark = {};
  }
  const levels = Object.fromEntries(XP_RINGS.map((ring) => [ring, summary.rings[ring].level])) as Record<
    XpRing,
    number
  >;
  const { shown, keep } = raiseLevelMark(mark, levels);
  if (keep) await database.localStorage.set(REFUGE_MARK, JSON.stringify(keep)).catch(() => undefined);
  return refugeState(shown);
}

// Relics already earned on this phone (id → first day): kept here, not synced, only
// added to, so that deleting a source never takes a relic back.
const RELICS_MARK = 'xp.relicsMark';
async function readRelics(rows: XpEventModel[], streak: StreakInput, today: string): Promise<Relic[]> {
  let mark: Record<string, string> = {};
  try {
    const raw = await database.localStorage.get<string>(RELICS_MARK);
    mark = raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    mark = {};
  }
  const relics = relicsAsOf(
    { gains: rows.map((row) => ({ ...ledgerRow(row), ring: row.ring as XpRing })), streak },
    today,
    mark,
  );
  const raised = raiseRelicMark(mark, relics);
  if (raised) await database.localStorage.set(RELICS_MARK, JSON.stringify(raised)).catch(() => undefined);
  return relics;
}

// The highest level, best streak and most battles ever seen on this phone: kept
// here (not synced, nothing new to store in the data) so that deleting a source
// never takes a region back. Only ever raised.
const ADVENTURE_MARK = 'xp.adventureMark';
async function readAdventure(
  gains: ReturnType<typeof ledgerRow>[],
  streak: StreakInput,
  today: string,
): Promise<Adventure> {
  let mark: AdventureProgress | undefined;
  try {
    const raw = await database.localStorage.get<string>(ADVENTURE_MARK);
    mark = raw ? (JSON.parse(raw) as AdventureProgress) : undefined;
  } catch {
    mark = undefined;
  }
  const adventure = adventureAsOf({ gains, streak }, today, mark);
  const { level, bestStreak, battlesWon } = adventure.progress;
  if (!mark || level > mark.level || bestStreak > mark.bestStreak || battlesWon > mark.battlesWon) {
    await database.localStorage.set(ADVENTURE_MARK, JSON.stringify(adventure.progress)).catch(() => undefined);
  }
  return adventure;
}

const ledgerRow = (row: XpEventModel) => ({
  day: row.day,
  amount: row.amount,
  source: row.source,
  sourceId: row.sourceId,
});

// Story 31.5 — what a finished week held, for its chapter: counted from the ledger,
// the Repos marks and the week's accepted quest. Nothing is invented: a week with
// no data reads as zeros.
export async function readChapterBasis(weekStart: string, today: string = localDayKey()): Promise<ChapterBasis> {
  const weekEnd = questWeekEnd(weekStart);
  const allRows = await database.get<XpEventModel>('xp_events').query(alive).fetch();
  const rows = allRows.filter((row) => !isMarkSource(row.source));
  const marks = marksOf(allRows);
  const comfort = await comfortFor(allRows, today);
  let streakInput: StreakInput;
  try {
    streakInput = await streakInputOf(
      rows.filter((row) => !isBonusSource(row.source)),
      marks,
      today,
      undefined,
      comfort,
    );
  } catch {
    streakInput = await streakInputOf(
      rows.filter((row) => !isBonusSource(row.source)),
      marks,
      today,
      new Set(),
      comfort,
    );
  }
  const equipment = await readEquipment(allRows, rows, streakInput, comfort, today);
  const asOfEnd = adventureAsOf({ gains: rows.map(ledgerRow), streak: streakInput }, weekEnd);
  const inWeek = (day: string): boolean => day >= weekStart && day <= weekEnd;
  const countOf = (source: string): number => rows.filter((row) => row.source === source && inWeek(row.day)).length;
  const rest = [...effectiveRestDays(marks.rests)].filter(inWeek);
  const quest = await questOutcomeOfWeek(weekStart);
  // The chapter tells the week that ended: its intention and the gear worn by its end.
  const aliveRows = allRows.filter((row) => row.deleted !== true);
  const toldIntention = intentionOf(intentEntries(aliveRows), weekStart, equipment.owned);
  const wornByEnd = wornFrom(
    wornEntries(aliveRows).filter((entry) => entry.day <= weekEnd),
    equipment.owned,
  );
  const wornAtEnd = Object.values(wornByEnd).flatMap((one) => {
    const item = equipment.owned.find((candidate) => candidate.id === one.itemId);
    return item ? [item] : [];
  });
  return {
    weekStart,
    sessions: countOf('workout'),
    lessons: countOf('lesson'),
    battleSteps: countOf('battle_step'),
    battlesWon: countOf('battle_won'),
    questGoals: quest.goals,
    questReached: quest.reached,
    // The evening of the Sunday: once it is over, an empty Sunday has broken the streak.
    streak: streakAtEndOfDay(streakInput, weekEnd, today > weekEnd),
    restDays: rest.length,
    level: asOfEnd.progress.level,
    regionId: asOfEnd.state.current.id,
    newRegionIds: asOfEnd.reachedDays.filter((line) => inWeek(line.day)).map((line) => line.regionId),
    gear: gearNames(wornAtEnd),
    intention: toldIntention ? gearNames([toldIntention])[0]! : null,
  };
}

async function streakInputOf(
  rows: readonly XpEventModel[],
  marks: ReturnType<typeof marksOf>,
  today: string,
  plannedRest?: Set<string>,
  comfort?: Comfort,
): Promise<StreakInput> {
  const dayXp = dayTotals(rows.map((row) => ({ day: row.day, amount: row.amount })));
  const first = [...dayXp.keys(), ...marks.rests, today].sort()[0]!;
  return {
    dayXp,
    restDays: marks.rests,
    rebirths: marks.rebirths,
    plannedRest: plannedRest ?? (await plannedRestFor(first, today)),
    ...(comfort ? { rebirthCooldownDays: comfort.rebirthCooldownDays } : {}),
    today,
  };
}

// ---------------------------------------------------------------- Repos and Renaissance

// The three writes below run one at a time, after any scan in progress: a double
// tap never writes twice, and a scan never reads a half-written mark.
let writeLock: Promise<unknown> = Promise.resolve();
function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const next = writeLock.then(async () => {
    await running?.catch(() => undefined);
    return work();
  });
  writeLock = next.catch(() => undefined);
  return next;
}

const notify = (): void => {
  listeners.forEach((listener) => listener());
  void import('./sync-executor').then((module) => module.runSync()).catch(() => undefined);
};

function markWrite(
  collection: ReturnType<typeof database.get<XpEventModel>>,
  existing: XpEventModel | undefined,
  mark: { source: XpMarkSource; sourceId: string; day: string },
  amount = 0,
): XpEventModel {
  const stamp = (record: XpEventModel): void => {
    record.syncKey = newId();
    record.pendingSync = true;
    record.updatedAt = new Date();
  };
  if (existing) {
    return existing.prepareUpdate((record) => {
      record.deleted = false;
      record.day = mark.day;
      stamp(record);
    });
  }
  return collection.prepareCreate((record) => {
    record._raw.id = newId();
    record.day = mark.day;
    record.ring = 'terre';
    record.source = mark.source;
    record.sourceId = mark.sourceId;
    record.amount = amount;
    record.proof = 'declared';
    record.rulesVersion = XP_RULES_VERSION;
    record.legacy = false;
    record.bonusPct = 0;
    record.deleted = false;
    stamp(record);
  });
}

// Starts Repos today for `days` days (at most what the month's quota allows, each
// month of a period counting its own). Returns the days marked; none when the
// quota is used up. Only from today on: a past day is never rewritten.
export function startRest(days: number, today: string = localDayKey()): Promise<string[]> {
  return exclusive(() => startRestNow(days, today));
}

async function startRestNow(days: number, today: string): Promise<string[]> {
  const rows = await database.get<XpEventModel>('xp_events').query(Q.where('source', 'rest')).fetch();
  const marked = rows.filter((row) => row.deleted !== true).map((row) => row.sourceId);
  const comfort = await comfortFor(await database.get<XpEventModel>('xp_events').query().fetch(), today);
  const toMark = restDaysToStart(marked, today, Math.max(0, Math.floor(days)), comfort.restPerMonth);
  if (toMark.length === 0) return [];
  const byDay = new Map(rows.map((row) => [row.sourceId, row] as const));
  const collection = database.get<XpEventModel>('xp_events');
  await database.write(async () => {
    await database.batch(
      ...toMark.map((day) => markWrite(collection, byDay.get(day), { source: 'rest', sourceId: day, day })),
    );
  });
  notify();
  return toMark;
}

// Ends Repos now: today and the days after it are normal again (the days
// already behind stay protected, and count in the quota).
export function endRest(today: string = localDayKey()): Promise<number> {
  return exclusive(() => endRestNow(today));
}

async function endRestNow(today: string): Promise<number> {
  const rows = await database
    .get<XpEventModel>('xp_events')
    .query(alive, Q.where('source', 'rest'), Q.where('day', Q.gte(today)))
    .fetch();
  if (rows.length === 0) return 0;
  await database.write(async () => {
    await database.batch(
      ...rows.map((row) =>
        row.prepareUpdate((record) => {
          record.deleted = true;
          record.syncKey = newId();
          record.pendingSync = true;
          record.updatedAt = new Date();
        }),
      ),
    );
  });
  notify();
  return rows.length;
}

// Takes the broken streak back when the conditions are met (rebirthStatus): the
// missed day is not counted and the previous length goes on. Returns whether it
// was taken. Amounts already granted are never touched.
export function takeRebirth(today: string = localDayKey()): Promise<boolean> {
  return exclusive(() => takeRebirthNow(today));
}

async function takeRebirthNow(today: string): Promise<boolean> {
  const collection = database.get<XpEventModel>('xp_events');
  const everyRow = await collection.query().fetch();
  const rows = everyRow.filter(
    (row) => row.deleted !== true && !isMarkSource(row.source) && !isBonusSource(row.source),
  );
  const marks = marksOf(everyRow);
  const status = rebirthStatus(
    await streakInputOf(rows, marks, today, undefined, await comfortFor(everyRow, today)),
    rows.filter((row) => row.amount > 0).map((row) => ({ day: row.day, ring: row.ring })),
  );
  if (!status.ready || !status.breakDay) return false;
  const breakDay = status.breakDay;
  const previous = everyRow.find((row) => row.source === 'rebirth' && row.sourceId === breakDay);
  await database.write(async () => {
    await database.batch(markWrite(collection, previous, { source: 'rebirth', sourceId: breakDay, day: today }));
  });
  notify();
  return true;
}

// ---------------------------------------------------------------- equipment (Story 31.7)

// What the equipment screen shows. Owned items are derived from the ledger and the
// data (nothing stored but a local mark that keeps them); what is worn is a small
// mark in the ledger (`equip`), swapped for free.
export interface EquipmentSlotView {
  slot: EquipmentSlot;
  ring: XpRing;
  // The worn item with its sharpness, null when the slot is empty.
  item: (OwnedItem & { sharp: Sharpness }) | null;
  // Every item owned for this slot (the worn one included).
  options: OwnedItem[];
}

export interface EquipmentView {
  slots: EquipmentSlotView[];
  owned: OwnedItem[];
  locked: ItemDef[];
  // Items gained in the last two days.
  gained: OwnedItem[];
  // The item put forward for this week (optional), and the week it is for.
  weekStart: string;
  intention: OwnedItem | null;
  comfort: Comfort;
}

// Local only, only ever added to (like the relics): an owned item is never lost.
const EQUIPMENT_MARK = 'xp.equipmentMark';
// Item id → the highest sharpening level it reached: an item put away keeps it.
const SHARP_MARK = 'xp.sharpMark';

async function readLocalJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await database.localStorage.get<string>(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const relicRowOf = (row: XpEventModel) => ({ ...ledgerRow(row), ring: row.ring as XpRing });

function wornEntries(alive: readonly XpEventModel[]): EquipEntry[] {
  const out: EquipEntry[] = [];
  for (const row of alive) {
    if (row.source !== 'equip') continue;
    const parsed = parseEquipSourceId(row.sourceId);
    if (parsed) out.push({ ...parsed, day: row.day, at: row.updatedAt.getTime() });
  }
  return out;
}

function intentEntries(alive: readonly XpEventModel[]): IntentEntry[] {
  const out: IntentEntry[] = [];
  for (const row of alive) {
    if (row.source !== 'intent') continue;
    const parsed = parseIntentSourceId(row.sourceId);
    if (parsed) out.push({ ...parsed, at: row.updatedAt.getTime() });
  }
  return out;
}

// What the worn items change. Worked out without the streak (no comfort item
// depends on it), so the streak itself can be built with the result.
async function comfortFor(everyRow: readonly XpEventModel[], today: string): Promise<Comfort> {
  const alive = everyRow.filter((row) => row.deleted !== true);
  const rows = alive.filter((row) => !isMarkSource(row.source));
  const streak: StreakInput = { dayXp: new Map(), restDays: marksOf(alive).rests, today };
  const mark = await readLocalJson<EquipmentMark>(EQUIPMENT_MARK, {});
  const owned = ownedItemsAsOf({ gains: rows.map(relicRowOf), streak }, today, mark);
  const worn = wornFrom(wornEntries(alive), owned);
  return comfortOf(Object.values(worn).map((one) => one.itemId));
}

// The Carte opens the map one level earlier: only the state shown changes, never
// the progress kept (so an unequipped Carte takes nothing that was truly reached).
function withMapBonus(adventure: Adventure, comfort: Comfort): Adventure {
  if (comfort.mapLevelBonus <= 0) return adventure;
  const state = mapState({ ...adventure.progress, level: adventure.progress.level + comfort.mapLevelBonus });
  return { ...adventure, state };
}

async function readEquipment(
  everyRow: readonly XpEventModel[],
  rows: readonly XpEventModel[],
  streak: StreakInput,
  comfort: Comfort,
  today: string,
): Promise<EquipmentView> {
  const alive = everyRow.filter((row) => row.deleted !== true);
  const gains = rows.map(relicRowOf);
  const wonIds = [...new Set(rows.filter((row) => row.source === 'battle_won').map((row) => row.sourceId))];
  const battles = wonIds.length
    ? await database
        .get<BattleModel>('battles')
        .query(Q.where('id', Q.oneOf(wonIds)))
        .fetch()
    : [];
  const mark = await readLocalJson<EquipmentMark>(EQUIPMENT_MARK, {});
  const owned = ownedItemsAsOf(
    {
      gains,
      streak,
      battles: battles
        .filter((battle) => battle.deleted !== true)
        .map((battle) => ({ id: battle.id, title: battle.title, reward: battle.reward })),
    },
    today,
    mark,
  );
  const raised = raiseEquipmentMark(mark, owned);
  if (raised) await database.localStorage.set(EQUIPMENT_MARK, JSON.stringify(raised)).catch(() => undefined);
  const worn = wornFrom(wornEntries(alive), owned);
  const sharpMark = await readLocalJson<Record<string, number>>(SHARP_MARK, {});
  const restDays = [...effectiveRestDays(streak.restDays ?? [])];
  let sharpChanged = false;
  const slots: EquipmentSlotView[] = EQUIPMENT_SLOTS.map((slot) => {
    const one = worn[slot];
    const item = one ? (owned.find((candidate) => candidate.id === one.itemId) ?? null) : null;
    let shown: EquipmentSlotView['item'] = null;
    if (one && item) {
      const sharp = sharpness(gains, SLOT_RING[slot], one.since, today, restDays, sharpMark[item.id] ?? 1);
      if (sharp.level > (sharpMark[item.id] ?? 1)) {
        sharpMark[item.id] = sharp.level;
        sharpChanged = true;
      }
      shown = { ...item, sharp };
    }
    return { slot, ring: SLOT_RING[slot], item: shown, options: owned.filter((candidate) => candidate.slot === slot) };
  });
  if (sharpChanged) await database.localStorage.set(SHARP_MARK, JSON.stringify(sharpMark)).catch(() => undefined);
  const weekStart = mondayOf(today);
  return {
    slots,
    owned,
    locked: lockedItems(owned),
    gained: recentlyGained(owned, today),
    weekStart,
    intention: intentionOf(intentEntries(alive), weekStart, owned),
    comfort,
  };
}

// Wears `itemId` in `slot` (or takes the slot's item off with null). Free, at any
// time. Returns false when the item is not owned or does not fit the slot.
export function equipItem(slot: EquipmentSlot, itemId: string | null, today: string = localDayKey()): Promise<boolean> {
  return exclusive(() => equipNow(slot, itemId, today));
}

async function equipNow(slot: EquipmentSlot, itemId: string | null, today: string): Promise<boolean> {
  const collection = database.get<XpEventModel>('xp_events');
  const everyRow = await collection.query().fetch();
  const alive = everyRow.filter((row) => row.deleted !== true);
  const mark = await readLocalJson<EquipmentMark>(EQUIPMENT_MARK, {});
  const owned = ownedItemsAsOf(
    {
      gains: alive.filter((row) => !isMarkSource(row.source)).map(relicRowOf),
      streak: { dayXp: new Map(), restDays: marksOf(alive).rests, today },
    },
    today,
    mark,
  );
  const plan = planEquip(owned, wornFrom(wornEntries(alive), owned), slot, itemId);
  if (!plan.ok) return false;
  if (plan.unchanged) return true;
  const wanted = plan.itemId ? equipSourceId(slot, plan.itemId) : null;
  const batch: Model[] = [];
  for (const row of everyRow) {
    if (row.source !== 'equip' || row.deleted === true || row.sourceId === wanted) continue;
    if (parseEquipSourceId(row.sourceId)?.slot !== slot) continue;
    batch.push(tombstone(row));
  }
  if (wanted) {
    const existing = everyRow.find((row) => row.source === 'equip' && row.sourceId === wanted);
    batch.push(markWrite(collection, existing, { source: 'equip', sourceId: wanted, day: today }));
  }
  await database.write(async () => {
    await database.batch(...batch);
  });
  notify();
  return true;
}

// Story 31.7 follow-up: the ring of the week's intention, which orients the weekly
// quest (null with no intention). Read by xp-quest-repo.
export async function readIntentionRing(today: string = localDayKey()): Promise<XpRing | null> {
  const everyRow = await database.get<XpEventModel>('xp_events').query().fetch();
  const alive = everyRow.filter((row) => row.deleted !== true);
  const mark = await readLocalJson<EquipmentMark>(EQUIPMENT_MARK, {});
  const owned = ownedItemsAsOf(
    {
      gains: alive.filter((row) => !isMarkSource(row.source)).map(relicRowOf),
      streak: { dayXp: new Map(), restDays: marksOf(alive).rests, today },
    },
    today,
    mark,
  );
  return intentionRing(intentionOf(intentEntries(alive), mondayOf(today), owned));
}

// Puts an item forward for the week of `today` (optional; null takes it back).
export function setIntention(itemId: string | null, today: string = localDayKey()): Promise<boolean> {
  return exclusive(() => setIntentionNow(itemId, today));
}

async function setIntentionNow(itemId: string | null, today: string): Promise<boolean> {
  const collection = database.get<XpEventModel>('xp_events');
  const everyRow = await collection.query().fetch();
  const alive = everyRow.filter((row) => row.deleted !== true);
  const weekStart = mondayOf(today);
  if (itemId !== null) {
    const mark = await readLocalJson<EquipmentMark>(EQUIPMENT_MARK, {});
    const owned = ownedItemsAsOf(
      {
        gains: alive.filter((row) => !isMarkSource(row.source)).map(relicRowOf),
        streak: { dayXp: new Map(), restDays: marksOf(alive).rests, today },
      },
      today,
      mark,
    );
    if (!owned.some((item) => item.id === itemId)) return false;
  }
  const wanted = itemId ? intentSourceId(weekStart, itemId) : null;
  const batch: Model[] = [];
  for (const row of everyRow) {
    if (row.source !== 'intent' || row.deleted === true || row.sourceId === wanted) continue;
    if (parseIntentSourceId(row.sourceId)?.weekStart !== weekStart) continue;
    batch.push(tombstone(row));
  }
  if (wanted) {
    const existing = everyRow.find((row) => row.source === 'intent' && row.sourceId === wanted);
    batch.push(markWrite(collection, existing, { source: 'intent', sourceId: wanted, day: weekStart }));
  }
  if (batch.length === 0) return true;
  await database.write(async () => {
    await database.batch(...batch);
  });
  notify();
  return true;
}

const tombstone = (row: XpEventModel): Model =>
  row.prepareUpdate((record) => {
    record.deleted = true;
    record.syncKey = newId();
    record.pendingSync = true;
    record.updatedAt = new Date();
  });

// What one action earned, for the line under a finished session.
export async function xpOfSource(source: XpSource, sourceId: string): Promise<{ amount: number; ring: XpRing } | null> {
  const [row] = await database
    .get<XpEventModel>('xp_events')
    .query(alive, Q.where('source', source), Q.where('source_id', sourceId))
    .fetch();
  return row && row.amount > 0 ? { amount: row.amount, ring: row.ring } : null;
}
