import { Q } from '@nozbe/watermelondb';
import {
  addDays,
  type CreateMealEntryRequest,
  type MealEntry,
  type NutritionDaySummary,
  type UpdateMealEntryRequest,
} from '@nexus/types';
import { database } from './database';
import { newId } from './id';
import { runSync } from './sync-executor';
import type { MealEntryModel } from './models/MealEntryModel';

// Story 26.6: meals live on the phone; local-sync.ts sends them.

const alive = Q.where('deleted', Q.notEq(true));

function touch(record: MealEntryModel): void {
  record.syncKey = newId();
  record.pendingSync = true;
  record.updatedAt = new Date();
}

// "HH:mm" local.
export function clockTime(date: Date = new Date()): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function toApiMeal(record: MealEntryModel): MealEntry {
  return {
    id: record.id,
    userId: '',
    date: record.date,
    mealType: record.mealType as MealEntry['mealType'],
    food: record.food,
    calories: record.calories,
    protein: record.protein,
    carbs: record.carbs,
    fat: record.fat,
    quantity: record.quantity,
    unit: record.unit,
    estimated: record.estimated === true,
    // Older entries had no time of their own: the moment they were added.
    time: record.time ?? clockTime(record.createdAt),
    createdAt: record.createdAt.toISOString(),
  };
}

function fillMeal(entry: MealEntryModel, input: CreateMealEntryRequest | UpdateMealEntryRequest): void {
  entry.date = input.date;
  entry.mealType = input.mealType;
  entry.food = input.food;
  entry.calories = input.calories;
  entry.protein = input.protein;
  entry.carbs = input.carbs;
  entry.fat = input.fat;
  entry.quantity = input.quantity;
  entry.unit = input.unit;
  if ('estimated' in input && input.estimated !== undefined) entry.estimated = input.estimated;
  if (input.time !== undefined) entry.time = input.time;
}

export async function listMealsOn(date: string): Promise<MealEntry[]> {
  const rows = await database
    .get<MealEntryModel>('meal_entries')
    .query(Q.where('date', date), alive, Q.sortBy('created_at', Q.asc))
    .fetch();
  // In the order they were eaten (a changed time moves it).
  return rows.map(toApiMeal).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
}

// Mel, 2026-10-17 — « réentrer une dernière entrée »: the entries of the
// `days` days before `date`, the latest first.
export async function listMealsBefore(date: string, days: number): Promise<MealEntry[]> {
  const rows = await database
    .get<MealEntryModel>('meal_entries')
    .query(
      Q.where('date', Q.gte(addDays(date, -days))),
      Q.where('date', Q.lt(date)),
      alive,
      Q.sortBy('date', Q.desc),
      Q.sortBy('created_at', Q.desc),
    )
    .fetch();
  return rows.map(toApiMeal);
}

export async function createMeal(input: CreateMealEntryRequest, id: string = newId()): Promise<MealEntry> {
  let record!: MealEntryModel;
  await database.write(async () => {
    record = await database.get<MealEntryModel>('meal_entries').create((entry) => {
      entry._raw.id = id;
      entry.deleted = false;
      // Mel, 2026-11-30: the time it's added, unless told otherwise.
      entry.time = clockTime();
      fillMeal(entry, input);
      touch(entry);
    });
  });
  void runSync();
  return toApiMeal(record);
}

export async function updateMeal(id: string, input: UpdateMealEntryRequest): Promise<MealEntry> {
  let record!: MealEntryModel;
  await database.write(async () => {
    record = await database.get<MealEntryModel>('meal_entries').find(id);
    await record.update((entry) => {
      fillMeal(entry, input);
      touch(entry);
    });
  });
  void runSync();
  return toApiMeal(record);
}

export async function deleteMeal(id: string): Promise<void> {
  await database.write(async () => {
    const record = await database.get<MealEntryModel>('meal_entries').find(id);
    await record.update((entry) => {
      entry.deleted = true;
      touch(entry);
    });
  });
  void runSync();
}

// Story 27.1: the days' totals, as nutrition-service.ts::getSummary (every
// day of [from, to], rounded; 0 for a day without a meal).
export async function summaryBetween(from: string, to: string): Promise<NutritionDaySummary[]> {
  const rows = await database
    .get<MealEntryModel>('meal_entries')
    .query(Q.where('date', Q.gte(from)), Q.where('date', Q.lte(to)), alive)
    .fetch();
  const byDay = new Map<string, { calories: number; protein: number; carbs: number; fat: number }>();
  for (const row of rows) {
    const sum = byDay.get(row.date) ?? { calories: 0, protein: 0, carbs: 0, fat: 0 };
    sum.calories += row.calories;
    sum.protein += row.protein;
    sum.carbs += row.carbs;
    sum.fat += row.fat;
    byDay.set(row.date, sum);
  }
  const days: NutritionDaySummary[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const sum = byDay.get(date);
    days.push({
      date,
      calories: Math.round(sum?.calories ?? 0),
      protein: Math.round(sum?.protein ?? 0),
      carbs: Math.round(sum?.carbs ?? 0),
      fat: Math.round(sum?.fat ?? 0),
    });
  }
  return days;
}
