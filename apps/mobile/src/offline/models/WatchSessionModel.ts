import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';
import type { WatchSessionKind } from '@nexus/types';

// Mel, 2026-09-30: a workout the watch recorded itself (a walk, a run…),
// read from Health Connect on the phone (health-sync.ts), sent to the PC with
// the watch's days and pulled back for a new phone (local-sync.ts).
export class WatchSessionModel extends Model {
  static table = 'watch_sessions';

  @field('date') date!: string;
  @date('start_at') startAt!: Date;
  @date('end_at') endAt!: Date;
  @field('kind') kind!: WatchSessionKind;
  @field('exercise_type') exerciseType!: number;
  @field('title') title!: string | null;
  @field('source') source!: string | null;
  @field('avg_heart_rate') avgHeartRate!: number | null;
  @field('max_heart_rate') maxHeartRate!: number | null;
  @field('distance_m') distanceM!: number | null;
  @field('elevation_m') elevationM!: number | null;
  @field('active_kcal') activeKcal!: number | null;
  @field('steps') steps!: number | null;
  @field('linked_workout_id') linkedWorkoutId!: string | null;
  // RoutePoint[] as JSON; null until read.
  @field('route_json') routeJson!: string | null;
  @field('route_pushed') routePushed!: boolean | null;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
