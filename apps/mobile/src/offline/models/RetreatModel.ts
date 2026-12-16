import { Model } from '@nozbe/watermelondb';
import { date, field, json, readonly } from '@nozbe/watermelondb/decorators';
import type { Retreat } from '@nexus/types';

const asRetreat = (raw: unknown): Retreat | null => (raw && typeof raw === 'object' ? (raw as Retreat) : null);

// Story 27.3: a monthly retreat, written by the PC (Gemini) and read here —
// see local-sync.ts (pull-only).
export class RetreatModel extends Model {
  static table = 'retreats';

  @field('month') month!: string;
  @json('content_json', asRetreat) content!: Retreat | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
