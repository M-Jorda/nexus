import { Model } from '@nozbe/watermelondb';
import { date, field, json, readonly } from '@nozbe/watermelondb/decorators';
import type { RecipeIngredient } from '@nexus/types';

const ingredients = (raw: unknown): RecipeIngredient[] => (Array.isArray(raw) ? (raw as RecipeIngredient[]) : []);

// Story 26.2: a recipe and its ingredients, one document — see local-sync.ts.
export class RecipeModel extends Model {
  static table = 'recipes';

  @field('name') name!: string;
  @field('portions') portions!: number;
  @field('favorite') favorite!: boolean;
  @date('last_used_at') lastUsedAt!: Date;
  @json('ingredients_json', ingredients) ingredients!: RecipeIngredient[];
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
