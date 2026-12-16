import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Mel, 2026-10-04 — the evening's felt energy (1–5) and what the morning
// forecast said; one per day, synced (local-sync.ts).
export class EnergyRatingModel extends Model {
  static table = 'energy_ratings';

  @field('date') date!: string;
  @field('rating') rating!: number;
  @field('forecast') forecast!: number | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
