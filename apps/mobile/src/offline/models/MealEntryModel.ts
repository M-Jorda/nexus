import { Model } from '@nozbe/watermelondb';
import { field, date, readonly } from '@nozbe/watermelondb/decorators';

export class MealEntryModel extends Model {
  static table = 'meal_entries';

  @field('date') date!: string;
  @field('meal_type') mealType!: string;
  @field('food') food!: string;
  @field('calories') calories!: number;
  @field('protein') protein!: number;
  @field('carbs') carbs!: number;
  @field('fat') fat!: number;
  @field('quantity') quantity!: number;
  @field('unit') unit!: string;
  // v22 (Mel, 2026-10-05): estimated by the AI from a photo.
  @field('estimated') estimated!: boolean | null;
  // v32 (Mel, 2026-11-30): when it was eaten, "HH:mm" (null: createdAt's).
  @field('time') time!: string | null;
  @field('pending_sync') pendingSync!: boolean;
  // v13 (Story 26.6): the engine's key, tombstone and last change.
  @field('sync_key') syncKey!: string | null;
  @field('deleted') deleted!: boolean | null;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
