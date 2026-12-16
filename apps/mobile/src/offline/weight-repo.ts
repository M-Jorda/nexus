import { Q } from '@nozbe/watermelondb';
import type { WeightLog } from '@nexus/types';
import { database } from './database';
import { newId } from './id';
import { runSync } from './sync-executor';
import type { WeightLogModel } from './models/WeightLogModel';

// Story 26.6: weigh-ins live on the phone (the scale's come from the PC's
// Health Connect pushes); local-sync.ts sends and brings them back.

const alive = Q.where('deleted', Q.notEq(true));

function touch(record: WeightLogModel): void {
  record.syncKey = newId();
  record.pendingSync = true;
  record.updatedAt = new Date();
}

function toApiLog(record: WeightLogModel): WeightLog {
  return {
    id: record.id,
    userId: '',
    date: record.logDate,
    weightKg: record.weightKg,
    waistCm: record.waistCm ?? null,
    createdAt: record.createdAt.toISOString(),
  };
}

// Oldest first (the chart's order).
export async function listWeightLogs(): Promise<WeightLog[]> {
  const rows = await database.get<WeightLogModel>('weight_logs').query(alive).fetch();
  return rows.map(toApiLog).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
}

export async function logWeight(input: {
  date: string;
  weightKg: number;
  waistCm?: number | null;
}): Promise<WeightLog> {
  let record!: WeightLogModel;
  await database.write(async () => {
    record = await database.get<WeightLogModel>('weight_logs').create((log) => {
      log._raw.id = newId();
      log.logDate = input.date;
      log.weightKg = input.weightKg;
      log.waistCm = input.waistCm ?? null;
      log.deleted = false;
      touch(log);
    });
  });
  void runSync();
  return toApiLog(record);
}

export async function updateWeightLog(
  id: string,
  input: { date: string; weightKg: number; waistCm?: number | null },
): Promise<WeightLog> {
  let record!: WeightLogModel;
  await database.write(async () => {
    record = await database.get<WeightLogModel>('weight_logs').find(id);
    await record.update((log) => {
      log.logDate = input.date;
      log.weightKg = input.weightKg;
      if (input.waistCm !== undefined) log.waistCm = input.waistCm;
      touch(log);
    });
  });
  void runSync();
  return toApiLog(record);
}

// A scale weigh-in is hidden by the server (the next push would recreate it).
export async function deleteWeightLog(id: string): Promise<void> {
  await database.write(async () => {
    const record = await database.get<WeightLogModel>('weight_logs').find(id);
    await record.update((log) => {
      log.deleted = true;
      touch(log);
    });
  });
  void runSync();
}
