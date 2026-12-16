import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Epic 26: a calendar domain and its colour, local-first — see local-sync.ts.
export class EventCategoryModel extends Model {
  static table = 'event_categories';

  @field('name') name!: string;
  @field('color') color!: string;
  @field('position') position!: number;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
