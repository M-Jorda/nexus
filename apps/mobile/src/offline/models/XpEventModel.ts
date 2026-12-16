import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';
import type { XpProof, XpRing } from '@nexus/types';

// Story 31.1 — one gain in the journey's ledger, written by the scanner
// (xp-repo.ts) and synced by the engine (local-sync.ts, 'xp_event').
export class XpEventModel extends Model {
  static table = 'xp_events';

  // The local day of the action, "YYYY-MM-DD".
  @field('day') day!: string;
  @field('ring') ring!: XpRing;
  @field('source') source!: string;
  @field('source_id') sourceId!: string;
  @field('amount') amount!: number;
  @field('proof') proof!: XpProof;
  @field('rules_version') rulesVersion!: number;
  // Earned by the first backfill ("Héritage").
  @field('legacy') legacy!: boolean;
  // Story 31.3: the streak's bonus in percent, frozen when the event was earned.
  @field('bonus_pct') bonusPct!: number;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
