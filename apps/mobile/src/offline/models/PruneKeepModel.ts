import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Story 27.3: a socle or task of the Vide's list kept until a date — see
// local-sync.ts.
export class PruneKeepModel extends Model {
  static table = 'prune_keeps';

  @field('entity_type') entityType!: 'socle' | 'task';
  @field('entity_id') entityId!: string;
  @date('until') until!: Date;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
