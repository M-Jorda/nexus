import { Q } from '@nozbe/watermelondb';
import {
  DEFAULT_STEPS_GOAL,
  addDays,
  autoRange,
  autoRuleDays,
  rangeCompletions,
  type CalendarRangeResponse,
  type EventCategory,
} from '@nexus/types';
import { database } from './database';
import { newId } from './id';
import { runSync } from './sync-executor';
import type { EventCategoryModel } from './models/EventCategoryModel';
import type { EventCompletionModel } from './models/EventCompletionModel';
import type { PersonModel } from './models/PersonModel';
import type { BattleModel } from './models/BattleModel';
import type { WorkoutLogModel } from './models/WorkoutLogModel';
import type { WorkoutExerciseModel } from './models/WorkoutExerciseModel';
import type { WorkoutSetModel } from './models/WorkoutSetModel';
import type { DailyActivityModel } from './models/DailyActivityModel';
import type { WeightLogModel } from './models/WeightLogModel';
import type { MealEntryModel } from './models/MealEntryModel';
import type { ExamenLogModel } from './models/ExamenLogModel';
import { listRulesUntil } from './events-repo';
import { readProfile } from './profile-store';
import { todayDateKey } from '../lib/format';

// Epic 26 (Story 26.1): the calendar's domains and the occurrences checked by
// hand live on the phone; local-sync.ts sends and brings them back. The
// automatic checks (workout done, steps…) still come from the API's range.

const alive = Q.where('deleted', Q.notEq(true));

function touch(record: { syncKey: string | null; pendingSync: boolean; updatedAt: Date }): void {
  record.syncKey = newId();
  record.pendingSync = true;
  record.updatedAt = new Date();
}

export async function listCategories(): Promise<EventCategory[]> {
  const rows = await database
    .get<EventCategoryModel>('event_categories')
    .query(alive, Q.sortBy('position', Q.asc), Q.sortBy('created_at', Q.asc))
    .fetch();
  return rows.map((row) => ({ id: row.id, name: row.name, color: row.color, position: row.position }));
}

// A new domain goes last, as on the server.
export async function saveCategory(input: { id?: string; name: string; color: string }): Promise<void> {
  await database.write(async () => {
    const collection = database.get<EventCategoryModel>('event_categories');
    if (input.id) {
      const category = await collection.find(input.id);
      await category.update((r) => {
        r.name = input.name.trim();
        r.color = input.color;
        touch(r);
      });
      return;
    }
    const all = await collection.query().fetch();
    await collection.create((category) => {
      category._raw.id = newId();
      category.name = input.name.trim();
      category.color = input.color;
      category.position = all.reduce((max, row) => Math.max(max, row.position + 1), 0);
      category.deleted = false;
      touch(category);
    });
  });
  void runSync();
}

// Its events keep existing without a domain (the server's SetNull; the local
// events keep the id until the next pull brings them back without it).
export async function deleteCategory(id: string): Promise<void> {
  await database.write(async () => {
    const category = await database.get<EventCategoryModel>('event_categories').find(id);
    await category.update((r) => {
      r.deleted = true;
      touch(r);
    });
  });
  void runSync();
}

export interface LocalCompletions {
  // "<eventId>:<day>" checked by hand, as the phone has them.
  done: Set<string>;
  // Changed on the phone, not sent yet: these win over the server's answer.
  pending: Map<string, boolean>;
}

export async function localCompletions(): Promise<LocalCompletions> {
  const rows = await database.get<EventCompletionModel>('event_completions').query().fetch();
  const done = new Set<string>();
  const pending = new Map<string, boolean>();
  for (const row of rows) {
    const key = `${row.eventId}:${row.date}`;
    if (!row.deleted) done.add(key);
    if (row.pendingSync) pending.set(key, !row.deleted);
  }
  return { done, pending };
}

// One occurrence (keyed on its start day) checked or unchecked by hand.
export async function setCompletion(eventId: string, date: string, done: boolean): Promise<void> {
  await database.write(async () => {
    const collection = database.get<EventCompletionModel>('event_completions');
    const rows = await collection.query(Q.where('event_id', eventId), Q.where('date', date)).fetch();
    const [row, ...extra] = rows;
    // A stray duplicate of the same day (never expected) goes with it.
    for (const duplicate of extra) await duplicate.destroyPermanently();
    if (!row) {
      if (!done) return;
      await collection.create((completion) => {
        completion._raw.id = newId();
        completion.eventId = eventId;
        completion.date = date;
        completion.deleted = false;
        touch(completion);
      });
      return;
    }
    // Unchecking always sends a delete: the server's is idempotent.
    await row.update((r) => {
      r.deleted = !done;
      touch(r);
    });
  });
  void runSync();
}

// ---------------------------------------------------------------- the whole range (Story 27.2)

const aliveRow = Q.where('deleted', Q.notEq(true));

// The calendar of [from, to] from the phone's tables, as the API's
// calendarRange (@nexus/types calendar-auto.ts computes the automatic checks).
export async function localCalendarRange(from: string, to: string): Promise<CalendarRangeResponse> {
  const today = todayDateKey();
  const [events, categories, manual, people, battles] = await Promise.all([
    listRulesUntil(to),
    listCategories(),
    database
      .get<EventCompletionModel>('event_completions')
      // Multi-day occurrences started before `from` are keyed on their start.
      .query(Q.where('date', Q.gte(addDays(from, -366))), Q.where('date', Q.lte(to)), aliveRow)
      .fetch(),
    database
      .get<PersonModel>('people')
      .query(Q.where('birthday', Q.notEq(null)), aliveRow)
      .fetch(),
    database.get<BattleModel>('battles').query(Q.where('status', 'active'), aliveRow).fetch(),
  ]);
  const { occurrences, earliest } = autoRange(events, from, to, today);
  const met = occurrences.length > 0 ? await localAutoDays(earliest, today) : null;
  // Mel, 2026-10-10 — Cap: every project's deadline in the range.
  const inRange = battles
    .filter((row) => row.deadline >= from && row.deadline <= to)
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
  const battle = inRange[0] ?? null;
  return {
    events,
    categories,
    completions: rangeCompletions(
      manual.map((row) => ({ eventId: row.eventId, date: row.date })),
      occurrences,
      met,
      today,
    ),
    birthdays: people.map((person) => ({ personId: person.id, name: person.name, birthday: person.birthday! })),
    battle: battle ? { id: battle.id, title: battle.title, deadline: battle.deadline } : null,
    battles: inRange.map((row) => ({ id: row.id, title: row.title, deadline: row.deadline })),
  };
}

async function localAutoDays(from: string, to: string) {
  const inRange = [Q.where('date', Q.gte(from)), Q.where('date', Q.lte(to))];
  const [logs, activity, weighIns, meals, examens, profile] = await Promise.all([
    database
      .get<WorkoutLogModel>('workout_logs')
      .query(...inRange, aliveRow)
      .fetch(),
    database
      .get<DailyActivityModel>('daily_activities')
      .query(...inRange)
      .fetch(),
    database
      .get<WeightLogModel>('weight_logs')
      .query(...inRange, aliveRow)
      .fetch(),
    database
      .get<MealEntryModel>('meal_entries')
      .query(...inRange, aliveRow)
      .fetch(),
    database
      .get<ExamenLogModel>('examen_logs')
      .query(...inRange, aliveRow)
      .fetch(),
    readProfile(),
  ]);
  // Sessions with at least one set done.
  const entries = logs.length
    ? await database
        .get<WorkoutExerciseModel>('workout_exercises')
        .query(Q.where('workout_log_id', Q.oneOf(logs.map((log) => log.id))), aliveRow)
        .fetch()
    : [];
  const doneSets = entries.length
    ? await database
        .get<WorkoutSetModel>('workout_sets')
        .query(
          Q.where('workout_exercise_id', Q.oneOf(entries.map((entry) => entry.id))),
          Q.where('completed_at', Q.notEq(null)),
          aliveRow,
        )
        .fetch()
    : [];
  const entryLog = new Map(entries.map((entry) => [entry.id, entry.workoutLogId]));
  const logsDone = new Set(doneSets.map((set) => entryLog.get(set.workoutExerciseId)));
  return autoRuleDays({
    workoutDays: logs.filter((log) => logsDone.has(log.id)).map((log) => log.date),
    steps: activity.map((row) => ({ date: row.date, steps: row.steps })),
    stepsGoal: profile?.personalInfo?.stepsGoal ?? DEFAULT_STEPS_GOAL,
    weighInDays: weighIns.map((log) => log.logDate),
    mealDays: meals.map((meal) => meal.date),
    examenDays: examens.map((log) => log.date),
  });
}
