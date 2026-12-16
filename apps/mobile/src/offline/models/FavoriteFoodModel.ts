import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Story 26.2: a favorite food (one per name) — see local-sync.ts.
export class FavoriteFoodModel extends Model {
  static table = 'favorite_foods';

  @field('name') name!: string;
  @field('calories') calories!: number;
  @field('protein') protein!: number;
  @field('carbs') carbs!: number;
  @field('fat') fat!: number;
  @field('source') source!: string | null;
  // Mel, 2026-11-12: the product's own serving (« barre », 21.5 g).
  @field('serving_label') servingLabel!: string | null;
  @field('serving_grams') servingGrams!: number | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
