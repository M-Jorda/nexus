import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Story 26.3: a fact about one person or one place — local-first, see local-sync.ts.
export class FactModel extends Model {
  static table = 'facts';

  @field('person_id') personId!: string | null;
  @field('place_id') placeId!: string | null;
  @field('text') text!: string;
  @field('origin') origin!: string;
  @field('source_note_id') sourceNoteId!: string | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
