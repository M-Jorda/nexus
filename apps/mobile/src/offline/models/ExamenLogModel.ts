import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Story 26.4 (Epic 21, Terre): the evening examen of a day — local-first, see local-sync.ts.
export class ExamenLogModel extends Model {
  static table = 'examen_logs';

  @field('date') date!: string;
  @field('note_id') noteId!: string;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
