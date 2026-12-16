import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Story 26.3: a place of the Mémoire — local-first, see local-sync.ts.
export class PlaceModel extends Model {
  static table = 'places';

  @field('name') name!: string;
  @field('address') address!: string | null;
  @field('note') note!: string | null;
  @field('origin') origin!: string;
  @field('source_note_id') sourceNoteId!: string | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
