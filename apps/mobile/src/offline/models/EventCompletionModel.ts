import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Epic 26: one occurrence of an event checked by hand (event, start day),
// local-first — see local-sync.ts. Unchecking tombstones it.
export class EventCompletionModel extends Model {
  static table = 'event_completions';

  @field('event_id') eventId!: string;
  @field('date') date!: string;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
