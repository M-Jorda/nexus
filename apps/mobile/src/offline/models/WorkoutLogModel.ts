import { Model } from '@nozbe/watermelondb';
import { date, field, json, readonly } from '@nozbe/watermelondb/decorators';
import type { WorkoutCoachReview } from '@nexus/types';
import { sanitizeCoachReview } from './training-json';

export class WorkoutLogModel extends Model {
  static table = 'workout_logs';

  // Calendar day "YYYY-MM-DD" (the user's local day), like the API.
  @field('date') date!: string;
  @field('name') name!: string;
  @date('started_at') startedAt!: Date | null;
  @date('ended_at') endedAt!: Date | null;
  @field('note') note!: string | null;
  @field('perceived_effort') perceivedEffort!: number | null;
  @field('soreness') soreness!: number | null;
  @field('soreness_note') sorenessNote!: string | null;
  // v14 (Story 27.1): the watch's heart rate during the session.
  @field('avg_heart_rate') avgHeartRate!: number | null;
  @field('max_heart_rate') maxHeartRate!: number | null;
  // v23 (Mel, 2026-10-06): the AI coach's reading of the session.
  @json('coach_review_json', sanitizeCoachReview) coachReview!: WorkoutCoachReview | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
