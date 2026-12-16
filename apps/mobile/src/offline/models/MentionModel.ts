import { Model } from '@nozbe/watermelondb';
import { field, readonly, date } from '@nozbe/watermelondb/decorators';
import type { MentionEntryType } from '@nexus/types';

export class MentionModel extends Model {
  static table = 'mentions';

  @field('person_id') personId!: string;
  @field('entry_type') entryType!: MentionEntryType;
  @field('entry_id') entryId!: string;
  @field('pending_sync') pendingSync!: boolean;
  // v13 (Story 26.6): the engine's key and tombstone.
  @field('sync_key') syncKey!: string | null;
  @field('deleted') deleted!: boolean | null;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
