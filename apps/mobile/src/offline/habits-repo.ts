import { Q } from '@nozbe/watermelondb';
import type { CreateHabitRequest, Frequency, Habit, HabitLog } from '@nexus/types';
import { database } from './database';
import { newId } from './id';
import { runSync } from './sync-executor';
import type { HabitModel } from './models/HabitModel';
import type { HabitLogModel } from './models/HabitLogModel';
import { completedThisPeriod, computeStreak } from '@nexus/types';
import { todayDateKey } from '../lib/format';

// Epic 26 (Story 26.1): habits read and written on the phone; local-sync.ts
// sends the changes and brings the server's back (the socles' automatic
// check-ins, what the web changed). Each write gets a fresh sync_key.

export type UpdateHabitInput = Partial<CreateHabitRequest> & { archived?: boolean };

// The detail screen's heatmap window, as the API's getLogs.
const LOGS_WINDOW_DAYS = 90;

const alive = Q.where('deleted', Q.notEq(true));

function touch(record: { syncKey: string | null; pendingSync: boolean; updatedAt: Date }): void {
  record.syncKey = newId();
  record.pendingSync = true;
  record.updatedAt = new Date();
}

function afterWrite(): void {
  void runSync();
}

function toApiLog(log: HabitLogModel): HabitLog {
  return {
    id: log.id,
    habitId: log.habitId,
    userId: '',
    date: log.date,
    completed: log.completed,
    createdAt: log.createdAt.toISOString(),
  };
}

function toApiHabit(habit: HabitModel, logs: HabitLogModel[], today: string): Habit {
  return {
    id: habit.id,
    userId: '',
    name: habit.name,
    icon: habit.icon,
    colour: habit.colour,
    frequency: habit.frequency as Frequency,
    streak: computeStreak(logs, habit.frequency),
    completedToday: completedThisPeriod(logs, habit.frequency, today),
    archived: habit.archived,
    createdAt: habit.createdAt.toISOString(),
    updatedAt: habit.updatedAt.toISOString(),
  };
}

async function logsOf(habitIds: string[]): Promise<Map<string, HabitLogModel[]>> {
  const byHabit = new Map<string, HabitLogModel[]>();
  if (habitIds.length === 0) return byHabit;
  const logs = await database
    .get<HabitLogModel>('habit_logs')
    .query(Q.where('habit_id', Q.oneOf(habitIds)), alive)
    .fetch();
  for (const log of logs) byHabit.set(log.habitId, [...(byHabit.get(log.habitId) ?? []), log]);
  return byHabit;
}

// Not archived, as the API's list.
export async function listHabits(): Promise<Habit[]> {
  const habits = await database
    .get<HabitModel>('habits')
    .query(alive, Q.where('archived', false), Q.sortBy('created_at', Q.asc))
    .fetch();
  const logs = await logsOf(habits.map((habit) => habit.id));
  const today = todayDateKey();
  return habits.map((habit) => toApiHabit(habit, logs.get(habit.id) ?? [], today));
}

export async function getHabit(id: string): Promise<Habit | null> {
  const [habit] = await database.get<HabitModel>('habits').query(Q.where('id', id), alive).fetch();
  if (!habit) return null;
  const logs = await logsOf([id]);
  return toApiHabit(habit, logs.get(id) ?? [], todayDateKey());
}

export async function habitLogs(id: string): Promise<HabitLog[]> {
  const since = new Date();
  since.setDate(since.getDate() - (LOGS_WINDOW_DAYS - 1));
  const sinceKey = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(2, '0')}-${String(since.getDate()).padStart(2, '0')}`;
  const logs = await database
    .get<HabitLogModel>('habit_logs')
    .query(Q.where('habit_id', id), Q.where('date', Q.gte(sinceKey)), alive, Q.sortBy('date', Q.asc))
    .fetch();
  return logs.map(toApiLog);
}

export async function createHabit(input: CreateHabitRequest): Promise<string> {
  const id = newId();
  await database.write(async () => {
    await database.get<HabitModel>('habits').create((habit) => {
      habit._raw.id = id;
      habit.name = input.name.trim();
      habit.icon = input.icon;
      habit.colour = input.colour;
      habit.frequency = input.frequency;
      habit.archived = false;
      habit.socle = false;
      habit.socleRequired = true;
      habit.autoRule = null;
      habit.minimal = null;
      habit.deleted = false;
      touch(habit);
    });
  });
  afterWrite();
  return id;
}

export async function updateHabit(id: string, input: UpdateHabitInput): Promise<void> {
  await database.write(async () => {
    const habit = await database.get<HabitModel>('habits').find(id);
    await habit.update((r) => {
      if (input.name !== undefined) r.name = input.name.trim();
      if (input.icon !== undefined) r.icon = input.icon;
      if (input.colour !== undefined) r.colour = input.colour;
      if (input.frequency !== undefined) r.frequency = input.frequency;
      if (input.archived !== undefined) r.archived = input.archived;
      touch(r);
    });
  });
  afterWrite();
}

// One row per (habit, day), as on the server: checking the same day again
// updates it under a fresh key.
export async function logHabit(habitId: string, completed: boolean, date: string = todayDateKey()): Promise<void> {
  await database.write(async () => {
    const [existing] = await database
      .get<HabitLogModel>('habit_logs')
      .query(Q.where('habit_id', habitId), Q.where('date', date), alive)
      .fetch();
    if (existing) {
      await existing.update((r) => {
        r.completed = completed;
        touch(r);
      });
      return;
    }
    await database.get<HabitLogModel>('habit_logs').create((log) => {
      log._raw.id = newId();
      log.habitId = habitId;
      log.date = date;
      log.completed = completed;
      log.deleted = false;
      touch(log);
    });
  });
  afterWrite();
}
