import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Story 27.1: one day of the watch (Health Connect), read on the phone and
// pulled back for a new phone — see local-sync.ts (pull-only).
export class DailyActivityModel extends Model {
  static table = 'daily_activities';

  @field('date') date!: string;
  @field('steps') steps!: number | null;
  @field('active_kcal') activeKcal!: number | null;
  @field('total_kcal') totalKcal!: number | null;
  @field('resting_heart_rate') restingHeartRate!: number | null;
  @field('sleep_minutes') sleepMinutes!: number | null;
  // Mel, 2026-09-30 (v18).
  @field('distance_m') distanceM!: number | null;
  @field('elevation_m') elevationM!: number | null;
  @field('deep_sleep_minutes') deepSleepMinutes!: number | null;
  @field('rem_sleep_minutes') remSleepMinutes!: number | null;
  @field('light_sleep_minutes') lightSleepMinutes!: number | null;
  @field('awake_minutes') awakeMinutes!: number | null;
  @field('spo2_avg') spo2Avg!: number | null;
  @field('spo2_min') spo2Min!: number | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
