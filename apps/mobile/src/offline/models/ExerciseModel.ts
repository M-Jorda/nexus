import { Model } from '@nozbe/watermelondb';
import { date, field, json, readonly } from '@nozbe/watermelondb/decorators';
import type {
  ExerciseCoach,
  ExerciseCoachNote,
  ExerciseMuscles,
  ExerciseSettings,
  ExerciseTrackingType,
} from '@nexus/types';
import { sanitizeCoach, sanitizeCoachNotes, sanitizeExerciseSettings, sanitizeMuscles } from './training-json';

// Epic 12 training tables share a sync contract that differs from the other
// offline tables: `sync_key` (a fresh random idempotency key on every local
// change) and a `deleted` tombstone — see training-sync-plan.ts for why.
export class ExerciseModel extends Model {
  static table = 'exercises';

  @field('name') name!: string;
  @field('name_key') nameKey!: string;
  @field('tracking_type') trackingType!: ExerciseTrackingType;
  @field('rest_seconds') restSeconds!: number | null;
  @field('is_seeded') isSeeded!: boolean;
  @date('archived_at') archivedAt!: Date | null;
  // v23 (Mel, 2026-10-06).
  @json('muscles_json', sanitizeMuscles) muscles!: ExerciseMuscles | null;
  @json('coach_json', sanitizeCoach) coach!: ExerciseCoach | null;
  // v30 (Mel, 2026-10-23).
  @json('coach_notes_json', sanitizeCoachNotes) coachNotes!: ExerciseCoachNote[] | null;
  // v39 (Story 32.1).
  @json('settings_json', sanitizeExerciseSettings) settings!: ExerciseSettings | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
