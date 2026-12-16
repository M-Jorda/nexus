import { Model } from '@nozbe/watermelondb';
import { field, date, readonly } from '@nozbe/watermelondb/decorators';

// One row per weigh-in (weight-service.ts), edited or deleted from the phone
// since Story 26.6 (the engine's key and tombstone, v13).
export class WeightLogModel extends Model {
  static table = 'weight_logs';

  @field('date') logDate!: string;
  @field('weight_kg') weightKg!: number;
  // Mel, 2026-10-04 (v19).
  @field('waist_cm') waistCm!: number | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string | null;
  @field('deleted') deleted!: boolean | null;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
