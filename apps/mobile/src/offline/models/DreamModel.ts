import { Model } from '@nozbe/watermelondb';
import { field, date, json, readonly } from '@nozbe/watermelondb/decorators';

function sanitizeStringArray(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
}

export class DreamModel extends Model {
  static table = 'dreams';

  @field('title') title!: string | null;
  @field('narrative') narrative!: string;
  @json('emotions_json', sanitizeStringArray) emotions!: string[];
  @json('symbols_json', sanitizeStringArray) symbols!: string[];
  @field('clarity_rating') clarityRating!: number | null;
  @field('pending_sync') pendingSync!: boolean;
  // v13 (Story 26.6): the engine's key and tombstone.
  @field('sync_key') syncKey!: string | null;
  @field('deleted') deleted!: boolean | null;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
