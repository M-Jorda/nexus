import { Q } from '@nozbe/watermelondb';
import {
  DEFAULT_STEPS_GOAL,
  PRACTICE_LOOKBACK_DAYS,
  addDays,
  autoCheckedSocles,
  PRUNE_KEEP_DAYS,
  SOCLE_WINDOW_DAYS,
  buildPractice,
  buildPruneItems,
  buildVent,
  type Practice,
  type PruneAction,
  type Vent,
  type Void,
} from '@nexus/types';
import type {
  AddInterviewRequest,
  ApplicationStatus,
  Battle,
  BattlePace,
  BattleStatus,
  ItemOrigin,
  JobApplication,
  Note,
  SaveApplicationRequest,
} from '@nexus/types';
import { database } from './database';
import { newId } from './id';
import { planHere } from '../ai/sort-here';
import { runSync } from './sync-executor';
import { toApiCard, toApiTask } from './memoire-repo';
import type { BattleModel } from './models/BattleModel';
import type { TaskModel } from './models/TaskModel';
import type { HabitModel } from './models/HabitModel';
import type { JobApplicationModel } from './models/JobApplicationModel';
import type { JobInterviewModel } from './models/JobInterviewModel';
import type { CardModel } from './models/CardModel';
import type { ExamenLogModel } from './models/ExamenLogModel';
import type { PracticeLearningModel } from './models/PracticeLearningModel';
import { livedDayKey, todayDateKey } from '../lib/format';
import { readProfile } from './profile-store';
import { logHabit } from './habits-repo';
import { aliveEvent, toApiEvent } from './events-repo';
import type { HabitLogModel } from './models/HabitLogModel';
import type { DailyActivityModel } from './models/DailyActivityModel';
import type { WorkoutLogModel } from './models/WorkoutLogModel';
import type { WorkoutExerciseModel } from './models/WorkoutExerciseModel';
import type { WorkoutSetModel } from './models/WorkoutSetModel';
import type { EventModel } from './models/EventModel';
import type { PruneKeepModel } from './models/PruneKeepModel';
import type { RetreatModel } from './models/RetreatModel';
import { deleteTask, saveTask } from './memoire-repo';
import { getNote } from './notes-repo';

// Story 26.4: the Voie's own records (battles, examens, learnings, socles —
// habits) and the job applications live on the phone; local-sync.ts sends
// them. The Terre / Vent / Vide cards still read their figures from the PC
// until Epic 27 moves those rules here.

const alive = Q.where('deleted', Q.notEq(true));
const DAY_MS = 86_400_000;

function touch(record: { syncKey: string | null; pendingSync: boolean; updatedAt: Date }): void {
  record.syncKey = newId();
  record.pendingSync = true;
  record.updatedAt = new Date();
}

async function write(action: () => Promise<unknown>): Promise<void> {
  await database.write(async () => {
    await action();
  });
  void runSync();
}

async function findAlive<T extends { deleted: boolean }>(table: string, id: string): Promise<T> {
  const record = await database.get(table).find(id);
  if ((record as unknown as T).deleted) throw new Error(`${table} ${id} was deleted`);
  return record as unknown as T;
}

const localDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

// ---------------------------------------------------------------- battles

// battle-service.ts::toApiBattle: steps open first, then by due day, then
// oldest; the pace compares the steps done with the time gone (±15 %).
const PACE_MARGIN = 0.15;

function toApiBattle(battle: BattleModel, tasks: TaskModel[], today: string): Battle {
  // Mel, 2026-10-10: the steps in the order Mel dragged them (as the API's
  // battle-service); the ones never placed after, oldest first.
  const steps = [...tasks].sort(
    (a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || a.createdAt.getTime() - b.createdAt.getTime(),
  );
  const done = steps.filter((task) => task.doneAt !== null).length;
  const start = localDay(battle.createdAt);
  const span = Math.max(1, daysBetween(start, battle.deadline));
  const elapsed = Math.min(1, Math.max(0, daysBetween(start, today) / span));
  const progress = steps.length > 0 ? done / steps.length : 0;
  let pace: BattlePace | null = null;
  if (battle.status === 'active' && steps.length > 0) {
    pace = progress < elapsed - PACE_MARGIN ? 'behind' : progress > elapsed + PACE_MARGIN ? 'ahead' : 'on_track';
  }
  return {
    id: battle.id,
    title: battle.title,
    deadline: battle.deadline,
    status: battle.status as BattleStatus,
    daysLeft: daysBetween(today, battle.deadline),
    tasksTotal: steps.length,
    tasksDone: done,
    progress,
    elapsed,
    pace,
    tasks: steps.map(toApiTask),
    why: battle.why ?? null,
    reward: battle.reward ?? null,
    createdAt: battle.createdAt.toISOString(),
    finishedAt: battle.finishedAt ? battle.finishedAt.toISOString() : null,
  };
}

async function activeBattleRecord(): Promise<BattleModel | null> {
  const rows = await database
    .get<BattleModel>('battles')
    // Mel, 2026-10-10: several at once — the nearest deadline (as Cap).
    .query(alive, Q.where('status', 'active'), Q.sortBy('deadline', Q.asc))
    .fetch();
  return rows[0] ?? null;
}

export async function getActiveBattle(): Promise<Battle | null> {
  const battle = await activeBattleRecord();
  if (!battle) return null;
  const tasks = await database.get<TaskModel>('tasks').query(Q.where('battle_id', battle.id), alive).fetch();
  return toApiBattle(battle, tasks, todayDateKey());
}

// Mel, 2026-10-10 — Cap, « Mes projets »: several at once, the nearest
// deadline first.
export async function listActiveBattles(): Promise<Battle[]> {
  const battles = await database.get<BattleModel>('battles').query(alive, Q.where('status', 'active')).fetch();
  if (battles.length === 0) return [];
  const tasks = await database
    .get<TaskModel>('tasks')
    .query(Q.where('battle_id', Q.oneOf(battles.map((battle) => battle.id))), alive)
    .fetch();
  const today = todayDateKey();
  return battles
    .map((battle) =>
      toApiBattle(
        battle,
        tasks.filter((task) => task.battleId === battle.id),
        today,
      ),
    )
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
}

export async function getBattle(id: string): Promise<Battle | null> {
  const [battle] = await database.get<BattleModel>('battles').query(Q.where('id', id), alive).fetch();
  if (!battle) return null;
  const tasks = await database.get<TaskModel>('tasks').query(Q.where('battle_id', id), alive).fetch();
  return toApiBattle(battle, tasks, todayDateKey());
}

// A project; its steps become tasks. Mel, 2026-10-10: several at once (no
// more « une bataille est déjà en cours »), with why it matters and its
// reward. Returns its id.
export async function createBattle(input: {
  title: string;
  deadline: string;
  steps?: string[];
  why?: string | null;
  reward?: string | null;
}): Promise<string> {
  const battleId = newId();
  await write(async () => {
    await database.get<BattleModel>('battles').create((battle) => {
      battle._raw.id = battleId;
      battle.title = input.title.trim();
      battle.deadline = input.deadline;
      battle.status = 'active';
      battle.finishedAt = null;
      battle.why = input.why?.trim() || null;
      battle.reward = input.reward?.trim() || null;
      battle.deleted = false;
      touch(battle);
    });
    for (const [position, title] of (input.steps ?? []).entries()) {
      await database.get<TaskModel>('tasks').create((task) => {
        task._raw.id = newId();
        task.title = title.trim();
        task.dueDate = null;
        task.dueTime = null;
        task.doneAt = null;
        task.origin = 'user';
        task.sourceNoteId = null;
        task.battleId = battleId;
        task.position = position;
        task.deleted = false;
        touch(task);
      });
    }
  });
  return battleId;
}

// Mel, 2026-10-10 — « je veux pouvoir changer l'ordre » of a project's
// steps: their places as dragged (only the ones that move are synced).
export async function reorderSteps(ids: string[]): Promise<void> {
  await write(async () => {
    const tasks = await database
      .get<TaskModel>('tasks')
      .query(Q.where('id', Q.oneOf(ids)), alive)
      .fetch();
    const byId = new Map(tasks.map((task) => [task.id, task]));
    for (const [position, id] of ids.entries()) {
      const task = byId.get(id);
      if (!task || task.position === position) continue;
      await task.update((r) => {
        r.position = position;
        touch(r);
      });
    }
  });
}

export async function updateBattle(
  id: string,
  input: { title?: string; deadline?: string; why?: string | null; reward?: string | null },
): Promise<void> {
  await write(async () => {
    const battle = await findAlive<BattleModel>('battles', id);
    await battle.update((r) => {
      if (input.title !== undefined) r.title = input.title.trim();
      if (input.deadline !== undefined) r.deadline = input.deadline;
      if (input.why !== undefined) r.why = input.why?.trim() || null;
      if (input.reward !== undefined) r.reward = input.reward?.trim() || null;
      touch(r);
    });
  });
}

export async function finishBattle(id: string, status: 'won' | 'abandoned'): Promise<void> {
  await write(async () => {
    const battle = await findAlive<BattleModel>('battles', id);
    if (battle.status !== 'active') return;
    await battle.update((r) => {
      r.status = status;
      r.finishedAt = new Date();
      touch(r);
    });
  });
}

// Mel, 2026-10-10 — Cap: each socle's last four weeks at a glance (Monday
// first, up to `day`), the days done.
export async function socleRegularity(day: string = livedDayKey()): Promise<{
  from: string;
  socles: Array<{ id: string; name: string; required: boolean; done: string[]; timesPerWeek: number | null }>;
}> {
  const monday = addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
  const from = addDays(monday, -21);
  const habits = await database
    .get<HabitModel>('habits')
    .query(alive, Q.where('socle', true), Q.where('archived', false))
    .fetch();
  if (habits.length === 0) return { from, socles: [] };
  const logs = await database
    .get<HabitLogModel>('habit_logs')
    .query(
      Q.where('habit_id', Q.oneOf(habits.map((habit) => habit.id))),
      Q.where('date', Q.gte(from)),
      Q.where('completed', true),
      alive,
    )
    .fetch();
  return {
    from,
    socles: habits
      .sort(
        (a, b) => Number(b.socleRequired) - Number(a.socleRequired) || a.createdAt.getTime() - b.createdAt.getTime(),
      )
      .map((habit) => ({
        id: habit.id,
        name: habit.name,
        required: habit.socleRequired,
        done: logs.filter((log) => log.habitId === habit.id).map((log) => log.date),
        timesPerWeek: habit.timesPerWeek ?? null,
      })),
  };
}

// ---------------------------------------------------------------- socles

// A socle is a habit (practice-service.ts): an existing habit of the same
// name becomes the socle rather than a duplicate.
// Mel, 2026-10-10: `timesPerWeek` — N times a week (null: every day).
export async function addSocle(input: {
  name: string;
  required: boolean;
  timesPerWeek?: number | null;
}): Promise<string> {
  let habitId = '';
  await write(async () => {
    const name = input.name.trim();
    const habits = await database.get<HabitModel>('habits').query(alive, Q.where('archived', false)).fetch();
    const existing = habits.find((habit) => habit.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      habitId = existing.id;
      await existing.update((r) => {
        r.socle = true;
        r.socleRequired = input.required;
        r.timesPerWeek = input.timesPerWeek ?? null;
        touch(r);
      });
      return;
    }
    habitId = newId();
    await database.get<HabitModel>('habits').create((habit) => {
      habit._raw.id = habitId;
      habit.name = name;
      habit.icon = '🎯';
      habit.colour = '#FF6B1A';
      habit.frequency = 'daily';
      habit.archived = false;
      habit.socle = true;
      habit.socleRequired = input.required;
      habit.autoRule = null;
      habit.minimal = null;
      habit.timesPerWeek = input.timesPerWeek ?? null;
      habit.deleted = false;
      touch(habit);
    });
  });
  return habitId;
}

export async function updateSocle(
  habitId: string,
  input: { name?: string; required?: boolean; timesPerWeek?: number | null },
): Promise<void> {
  await write(async () => {
    const habit = await findAlive<HabitModel>('habits', habitId);
    await habit.update((r) => {
      if (input.name !== undefined) r.name = input.name.trim();
      if (input.timesPerWeek !== undefined) r.timesPerWeek = input.timesPerWeek;
      if (input.required !== undefined) r.socleRequired = input.required;
      touch(r);
    });
  });
}

// Archived, not deleted: its history (logs, learnings) stays.
export async function removeSocle(habitId: string): Promise<void> {
  await write(async () => {
    const habit = await findAlive<HabitModel>('habits', habitId);
    await habit.update((r) => {
      r.archived = true;
      touch(r);
    });
  });
}

// ---------------------------------------------------------------- examen, learning

// The evening examen of today (one per day: a second one replaces the note).
export async function recordExamen(noteId: string, date: string = livedDayKey()): Promise<void> {
  await write(async () => {
    const collection = database.get<ExamenLogModel>('examen_logs');
    const [existing] = await collection.query(Q.where('date', date), alive).fetch();
    if (existing) {
      await existing.update((r) => {
        r.noteId = noteId;
        touch(r);
      });
      return;
    }
    await collection.create((log) => {
      log._raw.id = newId();
      log.date = date;
      log.noteId = noteId;
      log.deleted = false;
      touch(log);
    });
  });
  // Mel, 2026-10-12: its note sorted on the phone already → tomorrow's plan now.
  await planHere(noteId);
}

// Mel, 2026-10-10 — the examen's answer, out of the notes list ('app'):
// shown on that day's journal page.
export async function examenNoteOf(date: string): Promise<Note | null> {
  const [log] = await database.get<ExamenLogModel>('examen_logs').query(Q.where('date', date), alive).fetch();
  return log ? getNote(log.noteId) : null;
}

export async function recordLearning(habitId: string, noteId: string): Promise<void> {
  await write(() =>
    database.get<PracticeLearningModel>('practice_learnings').create((learning) => {
      learning._raw.id = newId();
      learning.habitId = habitId;
      learning.noteId = noteId;
      learning.deleted = false;
      touch(learning);
    }),
  );
}

// ---------------------------------------------------------------- job applications

// application-service.ts::toApiApplication: interviews by day, the notions
// met at it newest first; the list latest updated first.
async function toApiApplications(rows: JobApplicationModel[]): Promise<JobApplication[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const [interviews, cards] = await Promise.all([
    database
      .get<JobInterviewModel>('job_interviews')
      .query(Q.where('application_id', Q.oneOf(ids)), alive)
      .fetch(),
    database
      .get<CardModel>('cards')
      .query(Q.where('application_id', Q.oneOf(ids)), alive)
      .fetch(),
  ]);
  return rows.map((row) => ({
    id: row.id,
    company: row.company,
    role: row.role,
    status: row.status as ApplicationStatus,
    appliedAt: row.appliedAt,
    notes: row.notes,
    origin: row.origin as ItemOrigin,
    sourceNoteId: row.sourceNoteId,
    interviews: interviews
      .filter((interview) => interview.applicationId === row.id)
      .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
      .map((interview) => ({
        id: interview.id,
        date: interview.date,
        notes: interview.notes,
        sourceNoteId: interview.sourceNoteId,
        createdAt: interview.createdAt.toISOString(),
      })),
    cards: cards
      .filter((card) => card.applicationId === row.id)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map(toApiCard),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function listApplications(): Promise<JobApplication[]> {
  const rows = await database.get<JobApplicationModel>('job_applications').query(alive).fetch();
  return toApiApplications(rows.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()));
}

export async function getApplication(id: string): Promise<JobApplication | null> {
  const rows = await database.get<JobApplicationModel>('job_applications').query(Q.where('id', id), alive).fetch();
  return (await toApiApplications(rows))[0] ?? null;
}

const optional = (value: string | null | undefined) => (value?.trim() ? value.trim() : null);

export async function saveApplication(id: string | undefined, input: SaveApplicationRequest): Promise<string> {
  const applicationId = id ?? newId();
  await write(async () => {
    const fill = (application: JobApplicationModel): void => {
      application.company = input.company.trim();
      application.role = optional(input.role);
      application.status = input.status;
      application.appliedAt = input.appliedAt ?? null;
      application.notes = optional(input.notes);
      touch(application);
    };
    if (id) {
      await (await findAlive<JobApplicationModel>('job_applications', id)).update(fill);
      return;
    }
    await database.get<JobApplicationModel>('job_applications').create((application) => {
      application._raw.id = applicationId;
      application.origin = 'user';
      application.sourceNoteId = null;
      application.deleted = false;
      fill(application);
    });
  });
  return applicationId;
}

// Its interviews go with it (the server's cascade).
export async function deleteApplication(id: string): Promise<void> {
  await write(async () => {
    const application = await findAlive<JobApplicationModel>('job_applications', id);
    const interviews = await database
      .get<JobInterviewModel>('job_interviews')
      .query(Q.where('application_id', id), alive)
      .fetch();
    for (const interview of interviews) {
      await interview.update((r) => {
        r.deleted = true;
        touch(r);
      });
    }
    await application.update((r) => {
      r.deleted = true;
      touch(r);
    });
  });
}

// Having an interview moves an "applied" application forward.
export async function addInterview(applicationId: string, input: AddInterviewRequest): Promise<void> {
  await write(async () => {
    const application = await findAlive<JobApplicationModel>('job_applications', applicationId);
    await database.get<JobInterviewModel>('job_interviews').create((interview) => {
      interview._raw.id = newId();
      interview.applicationId = applicationId;
      interview.date = input.date ?? null;
      interview.notes = optional(input.notes);
      interview.sourceNoteId = null;
      interview.deleted = false;
      touch(interview);
    });
    if (application.status === 'applied') {
      await application.update((r) => {
        r.status = 'interview';
        touch(r);
      });
    }
  });
}

export async function removeInterview(interviewId: string): Promise<void> {
  await write(async () => {
    const interview = await findAlive<JobInterviewModel>('job_interviews', interviewId);
    await interview.update((r) => {
      r.deleted = true;
      touch(r);
    });
  });
}

// ---------------------------------------------------------------- Terre (Story 27.2)

// The day's socles, computed here with the API's function (@nexus/types
// practice.ts). A socle whose rule is met (steps, a set done) is checked
// first — a local check-in, sent by the sync; never unchecked. The day lived
// (until 05:00, Mel 2026-10-10).
export async function localPractice(day: string = livedDayKey()): Promise<Practice> {
  const habits = await database
    .get<HabitModel>('habits')
    .query(alive, Q.where('socle', true), Q.where('archived', false))
    .fetch();
  habits.sort(
    (a, b) => Number(b.socleRequired) - Number(a.socleRequired) || a.createdAt.getTime() - b.createdAt.getTime(),
  );
  const socles = habits.map((habit) => ({
    id: habit.id,
    name: habit.name,
    required: habit.socleRequired,
    autoRule: habit.autoRule,
    minimal: habit.minimal,
    createdDay: localDay(habit.createdAt),
    timesPerWeek: habit.timesPerWeek ?? null,
  }));
  const profile = await readProfile();
  const stepsGoal = profile?.personalInfo?.stepsGoal ?? DEFAULT_STEPS_GOAL;
  const [todayActivity] = await database
    .get<DailyActivityModel>('daily_activities')
    .query(Q.where('date', day))
    .fetch();
  const workoutDone = await setDoneOn(day);

  const socleIds = socles.map((socle) => socle.id);
  const readLogs = () =>
    socleIds.length
      ? database
          .get<HabitLogModel>('habit_logs')
          .query(
            Q.where('habit_id', Q.oneOf(socleIds)),
            Q.where('date', Q.gte(addDays(day, -PRACTICE_LOOKBACK_DAYS))),
            alive,
          )
          .fetch()
      : Promise.resolve([] as HabitLogModel[]);
  let logs = await readLogs();
  const toCheck = autoCheckedSocles({ socles, steps: todayActivity?.steps ?? null, stepsGoal, workoutDone }).filter(
    (habitId) => !logs.some((log) => log.habitId === habitId && log.date === day && log.completed),
  );
  if (toCheck.length > 0) {
    for (const habitId of toCheck) await logHabit(habitId, true, day);
    logs = await readLogs();
  }

  const [examens, absences, cards] = await Promise.all([
    database.get<ExamenLogModel>('examen_logs').query(Q.where('date', day), alive).fetchCount(),
    database
      .get<EventModel>('events')
      .query(Q.where('kind', 'absence'), Q.where('date', Q.lte(day)), aliveEvent)
      .fetch(),
    socleIds.length
      ? database
          .get<CardModel>('cards')
          .query(Q.where('habit_id', Q.oneOf(socleIds)), alive)
          .fetch()
      : Promise.resolve([] as CardModel[]),
  ]);
  const learnings: Record<string, number> = {};
  for (const card of cards) if (card.habitId) learnings[card.habitId] = (learnings[card.habitId] ?? 0) + 1;

  return buildPractice({
    day,
    socles,
    logs: logs.map((log) => ({ habitId: log.habitId, date: log.date, completed: log.completed })),
    steps: todayActivity?.steps ?? null,
    stepsGoal,
    workoutDone,
    examenDone: examens > 0,
    absences: absences.map(toApiEvent),
    learnings,
  });
}

// A session with at least one set done on `day`.
async function setDoneOn(day: string): Promise<boolean> {
  const logs = await database.get<WorkoutLogModel>('workout_logs').query(Q.where('date', day), alive).fetch();
  if (logs.length === 0) return false;
  const entries = await database
    .get<WorkoutExerciseModel>('workout_exercises')
    .query(Q.where('workout_log_id', Q.oneOf(logs.map((log) => log.id))), alive)
    .fetch();
  if (entries.length === 0) return false;
  const done = await database
    .get<WorkoutSetModel>('workout_sets')
    .query(
      Q.where('workout_exercise_id', Q.oneOf(entries.map((entry) => entry.id))),
      Q.where('completed_at', Q.notEq(null)),
      alive,
    )
    .fetchCount();
  return done > 0;
}

// ---------------------------------------------------------------- Vent, Vide (Story 27.3)

// Monday of the week of `day` (ISO).
function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
  return addDays(day, 1 - weekday);
}

export async function localVent(day: string = todayDateKey()): Promise<Vent> {
  const cards = await database
    .get<CardModel>('cards')
    .query(Q.where('source', Q.notEq(null)), alive, Q.sortBy('created_at', Q.desc))
    .fetch();
  return buildVent(cards.map(toApiCard), mondayOf(day));
}

export async function localVoid(day: string = todayDateKey()): Promise<Void> {
  const now = Date.now();
  const [retreats, keeps, habits, tasks, battles] = await Promise.all([
    database.get<RetreatModel>('retreats').query(alive, Q.sortBy('month', Q.desc)).fetch(),
    database
      .get<PruneKeepModel>('prune_keeps')
      .query(Q.where('until', Q.gt(now)), alive)
      .fetch(),
    database.get<HabitModel>('habits').query(alive, Q.where('socle', true), Q.where('archived', false)).fetch(),
    database.get<TaskModel>('tasks').query(Q.where('done_at', null), alive, Q.sortBy('created_at', Q.asc)).fetch(),
    database.get<BattleModel>('battles').query(Q.where('status', 'active'), alive).fetch(),
  ]);
  const windowStart = addDays(day, -SOCLE_WINDOW_DAYS);
  const logs = habits.length
    ? await database
        .get<HabitLogModel>('habit_logs')
        .query(
          Q.where('habit_id', Q.oneOf(habits.map((habit) => habit.id))),
          Q.where('completed', true),
          Q.where('date', Q.gte(windowStart)),
          Q.where('date', Q.lt(day)),
          alive,
        )
        .fetch()
    : [];
  const activeBattles = new Set(battles.map((battle) => battle.id));
  return {
    retreat: retreats[0]?.content ?? null,
    prune: buildPruneItems({
      today: day,
      now,
      kept: new Set(keeps.map((keep) => `${keep.entityType}:${keep.entityId}`)),
      socles: habits.map((habit) => ({
        id: habit.id,
        name: habit.name,
        minimal: habit.minimal,
        createdDay: localDay(habit.createdAt),
        doneDays: logs.filter((log) => log.habitId === habit.id).length,
      })),
      tasks: tasks.map((task) => ({
        id: task.id,
        title: task.title,
        createdAt: task.createdAt.getTime(),
        dueDate: task.dueDate,
        activeBattleStep: task.battleId !== null && activeBattles.has(task.battleId),
      })),
    }),
  };
}

// An item of the Vide's list: kept 60 days, the socle archived, the task done
// or deleted (void-service.ts::prune), on the phone.
export async function pruneLocally(input: { type: 'socle' | 'task'; id: string; action: PruneAction }): Promise<void> {
  if (input.action === 'archive') return removeSocle(input.id);
  if (input.action === 'done') {
    const task = await findAlive<TaskModel>('tasks', input.id);
    await saveTask(input.id, { title: task.title, done: true });
    return;
  }
  if (input.action === 'delete') return deleteTask(input.id);
  await write(async () => {
    const until = new Date(Date.now() + PRUNE_KEEP_DAYS * DAY_MS);
    const collection = database.get<PruneKeepModel>('prune_keeps');
    const [existing] = await collection
      .query(Q.where('entity_type', input.type), Q.where('entity_id', input.id))
      .fetch();
    if (existing) {
      await existing.update((r) => {
        r.until = until;
        r.deleted = false;
        touch(r);
      });
      return;
    }
    await collection.create((keep) => {
      keep._raw.id = newId();
      keep.entityType = input.type;
      keep.entityId = input.id;
      keep.until = until;
      keep.deleted = false;
      touch(keep);
    });
  });
}
