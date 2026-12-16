import { Model } from '@nozbe/watermelondb';
import { date, field, json, readonly } from '@nozbe/watermelondb/decorators';
import type { RecipeDraftIngredient } from '@nexus/types';

const ingredients = (raw: unknown): RecipeDraftIngredient[] =>
  Array.isArray(raw) ? (raw as RecipeDraftIngredient[]) : [];

// Story 26.2: a recipe the AI drafted from a dictation; the phone only
// discards it or turns it into a recipe — see local-sync.ts.
export class RecipeDraftModel extends Model {
  static table = 'recipe_drafts';

  @field('name') name!: string;
  @field('portions') portions!: number;
  @json('ingredients_json', ingredients) ingredients!: RecipeDraftIngredient[];
  @field('origin') origin!: string;
  @field('source_note_id') sourceNoteId!: string | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
