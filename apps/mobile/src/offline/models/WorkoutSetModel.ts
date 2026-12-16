import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

export class WorkoutSetModel extends Model {
  static table = 'workout_sets';

  @field('workout_exercise_id') workoutExerciseId!: string;
  @field('position') position!: number;
  @field('reps') reps!: number | null;
  @field('weight_kg') weightKg!: number | null;
  @field('duration_sec') durationSec!: number | null;
  @field('distance_m') distanceM!: number | null;
  @field('elevation_m') elevationM!: number | null;
  @field('rpe') rpe!: number | null;
  // v30 (Mel, 2026-10-23): « Tempo 3-2-1 », « 1½ »…; null: normal.
  @field('variant') variant!: string | null;
  // v33 (Story 30.2): a skill's best hold, in seconds.
  @field('hold_sec') holdSec!: number | null;
  // null = planned (pre-filled by "Refaire"), not performed yet.
  @date('completed_at') completedAt!: Date | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
