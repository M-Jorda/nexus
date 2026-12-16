import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Story 26.3: a task (its due day and time drive the reminders) — local-first, see local-sync.ts.
export class TaskModel extends Model {
  static table = 'tasks';

  @field('title') title!: string;
  @field('due_date') dueDate!: string | null;
  @field('due_time') dueTime!: string | null;
  @date('done_at') doneAt!: Date | null;
  @field('origin') origin!: string;
  @field('source_note_id') sourceNoteId!: string | null;
  @field('battle_id') battleId!: string | null;
  // v27 (Mel, 2026-10-10): its place among the project's steps.
  @field('position') position!: number | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
