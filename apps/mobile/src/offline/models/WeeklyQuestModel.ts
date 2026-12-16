import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';
import type { WeeklyQuestGoal } from '@nexus/types';

// Story 31.4 — the quest Mel accepted for one week, written by xp-quest-repo.ts
// and synced by the engine (local-sync.ts, 'weekly_quest'). Only the goals are
// stored; the progress is derived from the ledger each time.
export class WeeklyQuestModel extends Model {
  static table = 'weekly_quests';

  // The Monday of the week, "YYYY-MM-DD".
  @field('week_start') weekStart!: string;
  // JSON: [{ kind, target, ring, ref? }].
  @field('goals') goals!: string;
  @field('status') status!: 'open' | 'done' | 'failed';
  @field('bonus_xp') bonusXp!: number;
  @date('resolved_at') resolvedAt!: Date | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;

  get goalList(): WeeklyQuestGoal[] {
    try {
      const parsed: unknown = JSON.parse(this.goals);
      return Array.isArray(parsed) ? (parsed as WeeklyQuestGoal[]) : [];
    } catch {
      return [];
    }
  }
}
