import { Q } from '@nozbe/watermelondb';
import { database } from './database';
import { newId } from './id';
import { runSync } from './sync-executor';
import type { EnergyRatingModel } from './models/EnergyRatingModel';

// Mel, 2026-10-04 — the evening's felt energy, one per day; sent to the PC
// by the sync engine (energy_rating).

export interface EnergyRatingRow {
  date: string;
  rating: number;
  forecast: number | null;
}

export async function listEnergyRatings(): Promise<EnergyRatingRow[]> {
  const rows = await database
    .get<EnergyRatingModel>('energy_ratings')
    .query(Q.where('deleted', Q.notEq(true)))
    .fetch();
  return rows
    .map((row) => ({ date: row.date, rating: row.rating, forecast: row.forecast }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

// Rating the same day again changes it.
export async function rateEnergy(input: EnergyRatingRow): Promise<void> {
  await database.write(async () => {
    const collection = database.get<EnergyRatingModel>('energy_ratings');
    const [existing] = await collection.query(Q.where('date', input.date)).fetch();
    const fill = (row: EnergyRatingModel) => {
      row.rating = input.rating;
      row.forecast = input.forecast;
      row.deleted = false;
      row.syncKey = newId();
      row.pendingSync = true;
      row.updatedAt = new Date();
    };
    if (existing) {
      await existing.update(fill);
    } else {
      await collection.create((row) => {
        row._raw.id = newId();
        row.date = input.date;
        fill(row);
      });
    }
  });
  void runSync();
}
