import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';
import type { Familiarity } from '@nexus/types';

// Story 26.5: a lesson read away from the PC, to send — see local-sync.ts.
export class LessonReadModel extends Model {
  static table = 'lesson_reads';

  @field('lesson_id') lessonId!: string;
  // Mel, 2026-09-30 — the evening tag and QCM score (v17).
  @field('familiarity') familiarity!: Familiarity | null;
  @field('evening_right') eveningRight!: number | null;
  @field('evening_total') eveningTotal!: number | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
