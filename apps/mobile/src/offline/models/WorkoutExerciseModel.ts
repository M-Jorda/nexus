import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

export class WorkoutExerciseModel extends Model {
  static table = 'workout_exercises';

  @field('workout_log_id') workoutLogId!: string;
  @field('exercise_id') exerciseId!: string;
  @field('position') position!: number;
  @field('note') note!: string | null;
  // Mel, 2026-10-06 — supersets (v24).
  @field('superset_id') supersetId!: string | null;
  @field('rest_seconds') restSeconds!: number | null;
  // v33 (Story 30.2): null: the main part of the session.
  @field('section') section!: string | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
