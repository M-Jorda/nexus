import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Story 26.4: a job application — local-first, see local-sync.ts.
export class JobApplicationModel extends Model {
  static table = 'job_applications';

  @field('company') company!: string;
  @field('role') role!: string | null;
  @field('status') status!: string;
  @field('applied_at') appliedAt!: string | null;
  @field('notes') notes!: string | null;
  @field('origin') origin!: string;
  @field('source_note_id') sourceNoteId!: string | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
