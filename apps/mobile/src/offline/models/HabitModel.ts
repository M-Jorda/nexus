import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Epic 26: a habit (and a Voie socle), local-first — see local-sync.ts.
export class HabitModel extends Model {
  static table = 'habits';

  @field('name') name!: string;
  @field('icon') icon!: string;
  @field('colour') colour!: string;
  @field('frequency') frequency!: string;
  @field('archived') archived!: boolean;
  @field('socle') socle!: boolean;
  @field('socle_required') socleRequired!: boolean;
  @field('auto_rule') autoRule!: string | null;
  @field('minimal') minimal!: string | null;
  // v27 (Mel, 2026-10-10): done N times a week (null: every day).
  @field('times_per_week') timesPerWeek!: number | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
