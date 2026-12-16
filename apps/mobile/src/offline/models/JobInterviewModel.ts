import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Story 26.4: an interview of a job application — local-first, see local-sync.ts.
export class JobInterviewModel extends Model {
  static table = 'job_interviews';

  @field('application_id') applicationId!: string;
  @field('date') date!: string | null;
  @field('notes') notes!: string | null;
  @field('source_note_id') sourceNoteId!: string | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
