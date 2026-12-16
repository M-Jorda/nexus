import { Model } from '@nozbe/watermelondb';
import { field, date, readonly } from '@nozbe/watermelondb/decorators';

export class HabitLogModel extends Model {
  static table = 'habit_logs';

  @field('habit_id') habitId!: string;
  @field('date') date!: string;
  @field('completed') completed!: boolean;
  @field('pending_sync') pendingSync!: boolean;
  // v8 (Epic 26): the engine's key and tombstone; null on rows from before.
  @field('sync_key') syncKey!: string | null;
  @field('deleted') deleted!: boolean | null;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
