import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Story 26.4 (Epic 23, Feu): a battle — its steps are tasks — local-first, see local-sync.ts.
export class BattleModel extends Model {
  static table = 'battles';

  @field('title') title!: string;
  @field('deadline') deadline!: string;
  @field('status') status!: string;
  @date('finished_at') finishedAt!: Date | null;
  // v27 (Mel, 2026-10-10) — Cap: why it matters, the reward at the end.
  @field('why') why!: string | null;
  @field('reward') reward!: string | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
