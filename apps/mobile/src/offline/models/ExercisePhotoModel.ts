import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Story 30.4 — my own photo of an exercise: the file in the app's documents,
// copied to the PC by exercise-photo-repo.ts.
export class ExercisePhotoModel extends Model {
  static table = 'exercise_photos';

  @field('exercise_id') exerciseId!: string;
  @field('local_uri') localUri!: string;
  @field('pushed') pushed!: boolean;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
