import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Story 26.4 (Epic 22, Eau): a learning dictated from a socle, to file — local-first, see local-sync.ts.
export class PracticeLearningModel extends Model {
  static table = 'practice_learnings';

  @field('habit_id') habitId!: string;
  @field('note_id') noteId!: string;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
