import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Mel, 2026-10-04 — a progress photo on a weigh-in's day: the file in the
// app's documents, copied to the PC by photo-sync.ts.
export class WeightPhotoModel extends Model {
  static table = 'weight_photos';

  @field('date') date!: string;
  @field('weight_log_id') weightLogId!: string | null;
  @field('local_uri') localUri!: string;
  @field('pushed') pushed!: boolean;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
