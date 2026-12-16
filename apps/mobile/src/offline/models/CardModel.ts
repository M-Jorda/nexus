import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Story 26.3: a knowledge card (notion) or a coding stumble — local-first, see local-sync.ts.
export class CardModel extends Model {
  static table = 'cards';

  @field('kind') kind!: string;
  @field('title') title!: string;
  @field('body') body!: string;
  @field('problem') problem!: string | null;
  @field('fix') fix!: string | null;
  @field('project') project!: string | null;
  @field('context') context!: string | null;
  @field('origin') origin!: string;
  @field('source_note_id') sourceNoteId!: string | null;
  @field('habit_id') habitId!: string | null;
  @field('source') source!: string | null;
  @field('person_id') personId!: string | null;
  // v11: the job application it was met at.
  @field('application_id') applicationId!: string | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
