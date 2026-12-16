import { Q, type Model } from '@nozbe/watermelondb';
import {
  QUEST_MAX_GOALS,
  QUEST_PACE_WEEKS,
  QUEST_SOURCE,
  XP_RULES_VERSION,
  addDay,
  bossFor,
  goalKey,
  mergeGoals,
  proposeQuests,
  questEventAmount,
  questEventDay,
  questFocusCovered,
  questWeekEnd,
  questWeekOf,
  resolveQuest,
  summarizeQuest,
  type Boss,
  type BossBattle,
  type QuestActivity,
  type QuestGoal,
  type QuestHabit,
  type QuestRest,
  type QuestStatus,
  type QuestSummary,
  type WeeklyQuestGoal,
  type XpRing,
} from '@nexus/types';
import { database } from './database';
import { newId } from './id';
import { localDayKey } from '../lib/format';
import { listOccurrencesBetween } from './events-repo';
import type { WeeklyQuestModel } from './models/WeeklyQuestModel';
import type { XpEventModel } from './models/XpEventModel';
import type { HabitModel } from './models/HabitModel';
import type { HabitLogModel } from './models/HabitLogModel';
import type { BattleModel } from './models/BattleModel';
import type { TaskModel } from './models/TaskModel';

// Story 31.4 — the weekly quest and the boss, on the phone, with no PC and no AI.
// The proposals, the progress, the result and the boss all come from the pure
// rules in @nexus/types (xp-quest.ts); this file only reads the phone's data
// and writes the two things that are stored: the accepted quest (WeeklyQuest)
// and, once its week is over, the bonus as ONE XpEvent (source 'quest').
//
// Hook for later (not built): the coach's weekly review could pass its own
// proposals to `acceptQuest`; nothing here depends on it.

const alive = Q.where('deleted', Q.notEq(true));
const IGNORED = 'xp.questIgnored';
const SESSION_SOURCE = 'workout';
const LESSON_SOURCE = 'lesson';
const REST_SOURCE = 'rest';

// ---------------------------------------------------------------- activity

// What was done between two days: sessions and lessons from the ledger (the
// scanner already read their sources), habits from their own logs.
async function activityBetween(from: string, to: string): Promise<QuestActivity> {
  const [events, logs] = await Promise.all([
    database
      .get<XpEventModel>('xp_events')
      .query(
        alive,
        Q.where('source', Q.oneOf([SESSION_SOURCE, LESSON_SOURCE])),
        Q.where('day', Q.gte(from)),
        Q.where('day', Q.lte(to)),
      )
      .fetch(),
    database
      .get<HabitLogModel>('habit_logs')
      .query(alive, Q.where('completed', true), Q.where('date', Q.gte(from)), Q.where('date', Q.lte(to)))
      .fetch(),
  ]);
  const habitDays: Record<string, string[]> = {};
  for (const log of logs) (habitDays[log.habitId] ??= []).push(log.date);
  return {
    sessionDays: events.filter((event) => event.source === SESSION_SOURCE).map((event) => event.day),
    lessonDays: events.filter((event) => event.source === LESSON_SOURCE).map((event) => event.day),
    habitDays,
  };
}

async function restDaysIn(from: string, to: string): Promise<string[]> {
  const rows = await database
    .get<XpEventModel>('xp_events')
    .query(alive, Q.where('source', REST_SOURCE), Q.where('day', Q.gte(from)), Q.where('day', Q.lte(to)))
    .fetch();
  return rows.map((row) => row.sourceId);
}

// The week's Repos days and the sessions the calendar planned: a rest is never a failure.
async function weekRest(weekStart: string): Promise<QuestRest> {
  const end = questWeekEnd(weekStart);
  const [planned, restDays] = await Promise.all([listOccurrencesBetween(weekStart, end), restDaysIn(weekStart, end)]);
  return {
    restDays,
    plannedSessionDays: planned.filter(({ event }) => event.kind === 'workout').map(({ date }) => date),
  };
}

async function activeHabits(): Promise<QuestHabit[]> {
  const rows = await database.get<HabitModel>('habits').query(alive, Q.where('archived', false)).fetch();
  return rows.map((habit) => ({
    id: habit.id,
    perWeek:
      habit.timesPerWeek && habit.timesPerWeek > 0 ? habit.timesPerWeek : habit.frequency === 'weekly' ? 1 : null,
  }));
}

// ---------------------------------------------------------------- the boss

// The Feu battle that is the boss: the active one with the nearest deadline;
// failing that, one won during this week (so its reward can be shown).
async function bossBattle(weekStart: string): Promise<BossBattle | null> {
  const battles = database.get<BattleModel>('battles');
  const active = await battles.query(alive, Q.where('status', 'active'), Q.sortBy('deadline', Q.asc)).fetch();
  const sinceMs = new Date(`${weekStart}T00:00:00`).getTime();
  const won = active.length
    ? []
    : await battles.query(alive, Q.where('status', 'won'), Q.where('updated_at', Q.gte(sinceMs))).fetch();
  const battle = active[0] ?? won.find((one) => (one.finishedAt ?? one.updatedAt).getTime() >= sinceMs);
  if (!battle) return null;
  const tasks = await database.get<TaskModel>('tasks').query(Q.where('battle_id', battle.id), alive).fetch();
  return {
    title: battle.title,
    deadline: battle.deadline,
    reward: battle.reward?.trim() ? battle.reward.trim() : null,
    tasksTotal: tasks.length,
    tasksDone: tasks.filter((task) => task.doneAt !== null).length,
    won: battle.status === 'won',
  };
}

// ---------------------------------------------------------------- reading

export interface QuestResult {
  weekStart: string;
  status: QuestStatus;
  bonusXp: number;
  goals: number;
}

export interface QuestView {
  weekStart: string;
  // This week's accepted quest, with its progress derived now.
  quest: { id: string; status: QuestStatus; bonusXp: number; goals: WeeklyQuestGoal[]; summary: QuestSummary } | null;
  // The goals still on offer: not already accepted this week, and not ignored.
  proposals: QuestGoal[];
  // Mel ignored this week's proposals (on this phone).
  ignored: boolean;
  boss: Boss | null;
  // The ring of the week's intention: `covered` = it has a goal kind, `oriented` = a goal
  // of that ring is really among the proposals.
  focus: { ring: XpRing; covered: boolean; oriented: boolean } | null;
  // Habit names by id, for the goals shown.
  habitNames: Record<string, string>;
  // The latest resolved week before this one.
  last: QuestResult | null;
}

function toResult(row: WeeklyQuestModel): QuestResult {
  return { weekStart: row.weekStart, status: row.status, bonusXp: row.bonusXp, goals: row.goalList.length };
}

export async function readQuestView(today: string = localDayKey()): Promise<QuestView> {
  const weekStart = questWeekOf(today);
  const rows = await database.get<WeeklyQuestModel>('weekly_quests').query(alive).fetch();
  const mine = rows.find((row) => row.weekStart === weekStart) ?? null;
  const resolved = rows
    .filter((row) => row.weekStart < weekStart && row.status !== 'open')
    .sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1))[0];

  const from = addDay(weekStart, -7 * QUEST_PACE_WEEKS);
  const activity = await activityBetween(from, questWeekEnd(weekStart));
  let summary: QuestSummary | null = null;
  const rest = await weekRest(weekStart);
  if (mine) summary = summarizeQuest(mine.goalList, activity, weekStart, rest);

  let proposals: QuestGoal[] = [];
  const focusRing = await import('./xp-repo').then((module) => module.readIntentionRing(today)).catch(() => null);
  const ignored = (await database.localStorage.get<string>(IGNORED)) === weekStart;
  // Goals can be added to an open quest until it holds QUEST_MAX_GOALS.
  const canAdd = !mine || (mine.status === 'open' && mine.goalList.length < QUEST_MAX_GOALS);
  if (canAdd && !ignored) {
    const taken = new Set((mine?.goalList ?? []).map(goalKey));
    proposals = proposeQuests({
      weekStart,
      today,
      plannedSessionDays: rest.plannedSessionDays,
      habits: await activeHabits(),
      activity,
      restDays: rest.restDays,
      focusRing,
    }).filter((goal) => !taken.has(goalKey(goal)));
  }

  const habitRows = await database.get<HabitModel>('habits').query(alive).fetch();
  const habitNames = Object.fromEntries(habitRows.map((habit) => [habit.id, habit.name]));
  const battle = await bossBattle(weekStart);
  const progress = summary?.progress ?? [];
  return {
    weekStart,
    quest:
      mine && summary
        ? { id: mine.id, status: mine.status, bonusXp: mine.bonusXp, goals: mine.goalList, summary }
        : null,
    proposals,
    ignored,
    boss: bossFor({ battle, progress, today }),
    focus: focusRing
      ? {
          ring: focusRing,
          covered: questFocusCovered(focusRing),
          oriented: questFocusCovered(focusRing) && proposals.some((goal) => goal.ring === focusRing),
        }
      : null,
    habitNames,
    last: resolved ? toResult(resolved) : null,
  };
}

// Story 31.5 — the goals of a week's accepted quest and how many were reached,
// derived now (same rules as the result), for the week's chapter. 0/0 with no quest.
export async function questOutcomeOfWeek(weekStart: string): Promise<{ goals: number; reached: number }> {
  const [row] = await database
    .get<WeeklyQuestModel>('weekly_quests')
    .query(alive, Q.where('week_start', weekStart))
    .fetch();
  if (!row || row.goalList.length === 0) return { goals: 0, reached: 0 };
  const activity = await activityBetween(weekStart, questWeekEnd(weekStart));
  const summary = summarizeQuest(row.goalList, activity, weekStart, await weekRest(weekStart));
  return { goals: summary.total, reached: summary.reached };
}

// ---------------------------------------------------------------- writing

const stamp = (record: { syncKey: string; pendingSync: boolean; updatedAt: Date }): void => {
  record.syncKey = newId();
  record.pendingSync = true;
  record.updatedAt = new Date();
};

let writeLock: Promise<unknown> = Promise.resolve();
function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const next = writeLock.then(work);
  writeLock = next.catch(() => undefined);
  return next;
}

// Mel accepts any subset of this week's goals (0 writes nothing). One quest a
// week: later goals are ADDED to the open one (same kind and habit kept as it
// is, at most QUEST_MAX_GOALS); a resolved quest is never touched. Returns
// whether something was stored.
export function acceptQuest(weekStart: string, goals: readonly QuestGoal[]): Promise<boolean> {
  return exclusive(async () => {
    const picked = goals.slice(0, QUEST_MAX_GOALS);
    if (picked.length === 0) return false;
    const collection = database.get<WeeklyQuestModel>('weekly_quests');
    const [known] = await collection.query(Q.where('week_start', weekStart)).fetch();
    const current = known && known.deleted !== true ? known : null;
    if (current && current.status !== 'open') return false;
    const goalsNow = current ? current.goalList : [];
    const merged = mergeGoals(goalsNow, picked);
    if (current && merged.length === goalsNow.length) return false;
    await database.write(async () => {
      const fill = (record: WeeklyQuestModel): void => {
        record.weekStart = weekStart;
        record.goals = JSON.stringify(merged);
        record.status = 'open';
        record.bonusXp = 0;
        record.resolvedAt = null;
        record.deleted = false;
        stamp(record);
      };
      if (known) await known.update(fill);
      else {
        await collection.create((record) => {
          record._raw.id = newId();
          fill(record);
        });
      }
    });
    await database.localStorage.remove(IGNORED);
    notifyChanged();
    return true;
  });
}

// "Ignore" is kept on the phone only (not synced): the proposals are not shown
// again for that week. Nothing is stored in the ledger, nothing is lost.
export async function ignoreQuest(weekStart: string): Promise<void> {
  await database.localStorage.set(IGNORED, weekStart);
  notifyChanged();
}

type Listener = () => void;
const listeners = new Set<Listener>();
export function onQuestChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function notifyChanged(): void {
  listeners.forEach((listener) => listener());
  void import('./sync-executor').then((module) => module.runSync()).catch(() => undefined);
}

// ---------------------------------------------------------------- the result

// Called by the scanner once its events are written. Every accepted quest whose
// week ended (resolved from the Tuesday after it) and still `open` is resolved ONCE: its status is set and the
// bonus (40 per goal reached) is written as one XpEvent, source `quest`,
// sourceId = the Monday, in the ring of the majority of the goals reached. The
// event is exempt from the daily cap (the scanner leaves it out of the groups).
// An event already in the ledger is never touched: no second payment, no cut.
// Returns the rows written.
export async function resolveQuests(today: string = localDayKey()): Promise<number> {
  const open = await database.get<WeeklyQuestModel>('weekly_quests').query(alive, Q.where('status', 'open')).fetch();
  const batch: Model[] = [];
  const events = database.get<XpEventModel>('xp_events');
  for (const quest of open) {
    const goals = quest.goalList;
    const activity = await activityBetween(quest.weekStart, questWeekEnd(quest.weekStart));
    const result = resolveQuest(
      { weekStart: quest.weekStart, goals, status: quest.status },
      activity,
      today,
      await weekRest(quest.weekStart),
    );
    if (!result.resolve) continue;
    let bonus = result.bonusXp;
    if (result.bonusXp > 0 && result.ring) {
      const rows = await events.query(Q.where('source', QUEST_SOURCE), Q.where('source_id', quest.weekStart)).fetch();
      const alreadyThere = rows.find((row) => row.deleted !== true) ?? null;
      const tombstone = rows.find((row) => row.deleted === true) ?? null;
      bonus = questEventAmount(alreadyThere ? alreadyThere.amount : null, result.bonusXp);
      const ring = result.ring;
      if (!alreadyThere && tombstone) {
        batch.push(
          tombstone.prepareUpdate((record) => {
            record.deleted = false;
            record.amount = bonus;
            record.ring = ring;
            record.day = questEventDay(quest.weekStart);
            stamp(record);
          }),
        );
      } else if (!alreadyThere) {
        batch.push(
          events.prepareCreate((record) => {
            record._raw.id = newId();
            record.day = questEventDay(quest.weekStart);
            record.ring = ring;
            record.source = QUEST_SOURCE;
            record.sourceId = quest.weekStart;
            record.amount = bonus;
            record.proof = 'declared';
            record.rulesVersion = XP_RULES_VERSION;
            record.legacy = false;
            record.bonusPct = 0;
            record.deleted = false;
            stamp(record);
          }),
        );
      }
    }
    batch.push(
      quest.prepareUpdate((record) => {
        record.status = result.status;
        record.bonusXp = bonus;
        record.resolvedAt = new Date();
        stamp(record);
      }),
    );
  }
  if (batch.length === 0) return 0;
  await database.write(async () => {
    await database.batch(...batch);
  });
  return batch.length;
}
