import { recordBodyFromHealth } from '../health/body-composition';
import { Q } from '@nozbe/watermelondb';
import type { PutDailyActivityRequest } from '@nexus/types';
import { apiClient } from '../api/client';
import { database } from './database';
import type { WorkoutLogModel } from './models/WorkoutLogModel';
import type { DailyActivityModel } from './models/DailyActivityModel';
import { newId } from './id';
import {
  aggregateHeartRate,
  healthStatus,
  lastStepsReading,
  measureSession,
  readDailyHealth,
  readSessionHeartRate,
  readSessionRoute,
  readWatchSession,
  readWatchSessions,
  type SessionMeasures,
  type StepsSource,
  type WatchSessionRecord,
} from '../lib/health-connect';
import type { WatchSessionModel } from './models/WatchSessionModel';
import type { RoutePoint, WatchSessionInput } from '@nexus/types';
import { localDayKey } from '../lib/format';

// Story 13.2 — pushes the last 14 days of Health Connect activity after a
// sync, at most every 30 minutes, once Mel connected it in the settings.
const ENABLED_KEY = 'health.enabled';
const LAST_PUSH_KEY = 'health.lastPush';
const LAST_ATTEMPT_KEY = 'health.lastAttempt';
let inFlight: Promise<'pushed' | 'skipped' | 'failed'> | null = null;
const MIN_INTERVAL_MS = 30 * 60_000;
const DAYS = 14;
// Mel, 2026-09-28 — a session's heart rate is sent when the watch covered at
// least half of it (a watch stopped midway would skew the average), for a
// plausible session (the server counts 4 h at most).
const MIN_COVERAGE = 0.5;
const MAX_SESSION_SEC = 4 * 3600;
// Mel, 2026-09-30 (no heart rate for a session the watch did follow): or
// regular readings a few minutes apart over most of the session.
const MIN_SPARSE_COVERAGE = 0.8;
const MIN_SPARSE_READINGS = 6;
// Or the watch recorded its own workout over at least half the session:
// Health Connect's figures over their shared span (Mel, 2026-09-30).
const MIN_WATCH_OVERLAP = 0.5;
const MIN_WATCH_READINGS = 3;

const plausible = (avgBpm: number, maxBpm: number) => avgBpm >= 30 && avgBpm <= 230 && maxBpm <= 250;

// The watch's workout over the session, and the heart rate Health Connect
// computes over their shared span.
async function watchSessionHeartRate(start: Date, end: Date, durationSec: number) {
  const watch = await readWatchSession(start, end);
  if (!watch || watch.overlapSec < MIN_WATCH_OVERLAP * durationSec) return null;
  const from = new Date(Math.max(start.getTime(), watch.start.getTime()));
  const to = new Date(Math.min(end.getTime(), watch.end.getTime()));
  const heartRate = await aggregateHeartRate(from, to);
  return heartRate && heartRate.count >= MIN_WATCH_READINGS && plausible(heartRate.avgBpm, heartRate.maxBpm)
    ? heartRate
    : null;
}

// The watch's heart rate during the finished sessions of the pushed days
// (read here, not through training-repo: that one triggers the sync, which
// pushes health — no import cycle).
async function sessionHeartRates(): Promise<NonNullable<PutDailyActivityRequest['workouts']>> {
  const since = localDayKey(new Date(Date.now() - (DAYS - 1) * 86_400_000));
  const logs = await database
    .get<WorkoutLogModel>('workout_logs')
    .query(
      Q.where('deleted', false),
      Q.where('date', Q.gte(since)),
      Q.where('started_at', Q.notEq(null)),
      Q.where('ended_at', Q.notEq(null)),
    )
    .fetch();
  const result: NonNullable<PutDailyActivityRequest['workouts']> = [];
  for (const log of logs) {
    if (!log.startedAt || !log.endedAt) continue;
    const durationSec = (log.endedAt.getTime() - log.startedAt.getTime()) / 1000;
    if (durationSec <= 0 || durationSec > MAX_SESSION_SEC) continue;
    const heartRate = await readSessionHeartRate(log.startedAt, log.endedAt);
    if (
      heartRate &&
      (heartRate.coveredSec >= MIN_COVERAGE * durationSec ||
        (heartRate.count >= MIN_SPARSE_READINGS && heartRate.sparseCoveredSec >= MIN_SPARSE_COVERAGE * durationSec)) &&
      plausible(heartRate.avgBpm, heartRate.maxBpm)
    ) {
      result.push({ workoutId: log.id, avgHeartRate: heartRate.avgBpm, maxHeartRate: heartRate.maxBpm });
      continue;
    }
    const fromWatch = await watchSessionHeartRate(log.startedAt, log.endedAt, durationSec).catch(() => null);
    if (fromWatch) {
      result.push({ workoutId: log.id, avgHeartRate: fromWatch.avgBpm, maxHeartRate: fromWatch.maxBpm });
    }
  }
  return result;
}

export async function isHealthSyncEnabled(): Promise<boolean> {
  return (await database.localStorage.get<boolean>(ENABLED_KEY)) === true;
}

export async function setHealthSyncEnabled(enabled: boolean): Promise<void> {
  await database.localStorage.set(ENABLED_KEY, enabled);
}

export async function lastHealthPush(): Promise<number | null> {
  const value = await database.localStorage.get<number>(LAST_PUSH_KEY);
  return typeof value === 'number' ? value : null;
}

// `force` skips the 30-minute throttle (the settings' "Synchroniser"). The
// throttle counts attempts, not successes (a failing push must not re-read
// Health Connect on every sync); one push at a time. Never throws.
export function pushHealthActivity({ force = false } = {}): Promise<'pushed' | 'skipped' | 'failed'> {
  inFlight ??= push(force).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function push(force: boolean): Promise<'pushed' | 'skipped' | 'failed'> {
  try {
    if (!(await isHealthSyncEnabled()) || (await healthStatus()) !== 'available') {
      return 'skipped';
    }
    const lastAttempt = await database.localStorage.get<number>(LAST_ATTEMPT_KEY);
    if (!force && typeof lastAttempt === 'number' && Date.now() - lastAttempt < MIN_INTERVAL_MS) {
      return 'skipped';
    }
    await database.localStorage.set(LAST_ATTEMPT_KEY, Date.now());
    const payload = await readDailyHealth(DAYS);
    const outgoing = await sessionsToPush().catch(() => ({ sessions: [], withRoute: [] as string[] }));
    if (payload) {
      payload.workouts = await sessionHeartRates().catch(() => []);
      if (outgoing.sessions.length > 0) payload.sessions = outgoing.sessions;
    }
    if (
      !payload ||
      (payload.days.length === 0 &&
        (payload.weights ?? []).length === 0 &&
        (payload.workouts ?? []).length === 0 &&
        (payload.sessions ?? []).length === 0)
    ) {
      return 'skipped';
    }
    await apiClient.put('/activity/daily', payload);
    await markRoutesPushed(outgoing.withRoute).catch(() => undefined);
    await database.localStorage.set(LAST_PUSH_KEY, Date.now());
    return 'pushed';
  } catch (err) {
    console.warn('Health Connect push failed', err);
    return 'failed';
  }
}

// Story 27.1 — the same reading kept on the phone, with or without the PC:
// the watch's days (daily_activities) and each finished session's heart
// rate (workout_logs), so the energy estimate computes here. A field the
// watch couldn't read is absent and keeps its value. At most every 5
// minutes (Mel, 2026-09-30: the Accueil showed steps far behind the watch),
// one at a time; never throws.
const LAST_LOCAL_READ_KEY = 'health.lastLocalRead';
const LOCAL_MIN_INTERVAL_MS = 5 * 60_000;
let localInFlight: Promise<void> | null = null;

// Told after each reading kept on the phone: the screens and the widget
// built on it refresh (app/_layout.tsx — here, it would close an import
// cycle through the widget's repositories).
type HealthRecordedListener = () => void;
const recordedListeners = new Set<HealthRecordedListener>();

export function onHealthRecorded(listener: HealthRecordedListener): () => void {
  recordedListeners.add(listener);
  return () => recordedListeners.delete(listener);
}

export function recordHealthLocally({ force = false } = {}): Promise<void> {
  localInFlight ??= readIntoPhone(force).finally(() => {
    localInFlight = null;
  });
  return localInFlight;
}

async function readIntoPhone(force: boolean): Promise<void> {
  try {
    if (!(await isHealthSyncEnabled()) || (await healthStatus()) !== 'available') return;
    const last = await database.localStorage.get<number>(LAST_LOCAL_READ_KEY);
    if (!force && typeof last === 'number' && Date.now() - last < LOCAL_MIN_INTERVAL_MS) return;
    await database.localStorage.set(LAST_LOCAL_READ_KEY, Date.now());
    const payload = await readDailyHealth(DAYS);
    // Mel, 2026-11-03: the Renpho scale's measures, kept on the phone.
    await recordBodyFromHealth().catch(() => undefined);
    const sessions = await sessionHeartRates().catch(() => []);
    const watchPlan = await planWatchSessions().catch(() => []);
    const today = localDayKey(new Date());
    const before = await todayRows(today);
    await database.write(async () => {
      await applyWatchSessions(watchPlan);
      const collection = database.get<DailyActivityModel>('daily_activities');
      for (const day of payload?.days ?? []) {
        // Every row of that day (a second one would otherwise keep an old figure
        // on display — Mel, 2026-10-01).
        const sameDay = await collection.query(Q.where('date', day.date)).fetch();
        const existing = sameDay[0];
        const fill = (row: DailyActivityModel): void => {
          if (day.steps !== undefined) row.steps = day.steps;
          if (day.activeKcal !== undefined) row.activeKcal = day.activeKcal;
          if (day.totalKcal !== undefined) row.totalKcal = day.totalKcal;
          if (day.restingHeartRate !== undefined) row.restingHeartRate = day.restingHeartRate;
          if (day.sleepMinutes !== undefined) row.sleepMinutes = day.sleepMinutes;
          if (day.distanceM !== undefined) row.distanceM = day.distanceM;
          if (day.elevationM !== undefined) row.elevationM = day.elevationM;
          if (day.deepSleepMinutes !== undefined) row.deepSleepMinutes = day.deepSleepMinutes;
          if (day.remSleepMinutes !== undefined) row.remSleepMinutes = day.remSleepMinutes;
          if (day.lightSleepMinutes !== undefined) row.lightSleepMinutes = day.lightSleepMinutes;
          if (day.awakeMinutes !== undefined) row.awakeMinutes = day.awakeMinutes;
          if (day.spo2Avg !== undefined) row.spo2Avg = day.spo2Avg;
          if (day.spo2Min !== undefined) row.spo2Min = day.spo2Min;
          row.updatedAt = new Date();
        };
        if (existing) {
          for (const row of sameDay) await row.update(fill);
        } else {
          await collection.create((row) => {
            row._raw.id = newId();
            row.date = day.date;
            row.steps = null;
            row.activeKcal = null;
            row.totalKcal = null;
            row.restingHeartRate = null;
            row.sleepMinutes = null;
            row.distanceM = null;
            row.elevationM = null;
            row.deepSleepMinutes = null;
            row.remSleepMinutes = null;
            row.lightSleepMinutes = null;
            row.awakeMinutes = null;
            row.spo2Avg = null;
            row.spo2Min = null;
            row.syncKey = '';
            row.pendingSync = false;
            row.deleted = false;
            fill(row);
          });
        }
      }
      for (const session of sessions) {
        const log = await database
          .get<WorkoutLogModel>('workout_logs')
          .find(session.workoutId)
          .catch(() => null);
        if (!log || (log.avgHeartRate === session.avgHeartRate && log.maxHeartRate === session.maxHeartRate)) continue;
        await log.update((r) => {
          r.avgHeartRate = session.avgHeartRate;
          r.maxHeartRate = session.maxHeartRate;
        });
      }
    });
    const after = await todayRows(today);
    await logRead({
      at: Date.now(),
      forced: force,
      read: payload?.days.find((day) => day.date === today)?.steps ?? null,
      before: before.steps,
      after: after.steps,
      rows: after.count,
      aggregate: lastStepsReading()?.aggregate ?? null,
      sources: lastStepsReading()?.sources ?? [],
      cappedFrom: lastStepsReading()?.cappedFrom,
    });
    recordedListeners.forEach((listener) => listener());
  } catch (err) {
    await logRead({
      at: Date.now(),
      forced: force,
      read: null,
      before: null,
      after: null,
      rows: 0,
      error: err instanceof Error ? err.message.slice(0, 120) : String(err).slice(0, 120),
    }).catch(() => undefined);
    console.warn('Health Connect local read failed', err);
  }
}

// Mel, 2026-10-01 (the Accueil showed 38,000 steps while Health Connect,
// read live, gave 13,000): each reading kept on the phone, with today's steps
// as read, as stored before and after, and how many rows today has — shown
// under Données santé, so the next odd figure says where it came from.
const READ_LOG_KEY = 'health.readLog';
const READ_LOG_SIZE = 20;

export interface HealthReadLogEntry {
  at: number;
  forced: boolean;
  read: number | null;
  before: number | null;
  after: number | null;
  rows: number;
  error?: string;
  // Health Connect's own total for today, and today's steps per app (raw
  // sum, then overlaps removed) — 2026-10-04.
  aggregate?: number | null;
  sources?: StepsSource[];
  // Mel, 2026-11-11: read that high, overruled by the day's distance.
  cappedFrom?: number;
}

async function todayRows(today: string): Promise<{ steps: number | null; count: number }> {
  const rows = await database
    .get<DailyActivityModel>('daily_activities')
    .query(Q.where('date', today))
    .fetch()
    .catch(() => []);
  return { steps: rows[0]?.steps ?? null, count: rows.length };
}

async function logRead(entry: HealthReadLogEntry): Promise<void> {
  const log = await readHealthLog();
  await database.localStorage.set(READ_LOG_KEY, JSON.stringify([entry, ...log].slice(0, READ_LOG_SIZE)));
}

export async function readHealthLog(): Promise<HealthReadLogEntry[]> {
  try {
    const raw = await database.localStorage.get<string>(READ_LOG_KEY);
    return raw ? (JSON.parse(raw) as HealthReadLogEntry[]) : [];
  } catch {
    return [];
  }
}

// --- The watch's own workouts (Mel, 2026-09-30) ---------------------------------

// Measures still arriving from the watch for a while after a workout.
const REMEASURE_MS = 48 * 3_600_000;

interface WatchPlan {
  record: WatchSessionRecord;
  linkedWorkoutId: string | null;
  measures: SessionMeasures | null;
  route: RoutePoint[] | null;
}

// A watch workout covering at least half a NEXUS session (or the reverse) is
// that session: counted once, as the session.
function overlapSec(a: { start: number; end: number }, b: { start: number; end: number }): number {
  return Math.max(0, (Math.min(a.end, b.end) - Math.max(a.start, b.start)) / 1000);
}

// Read outside the database writer (Health Connect calls): what to store.
async function planWatchSessions(): Promise<WatchPlan[]> {
  const since = new Date(Date.now() - DAYS * 86_400_000);
  const records = await readWatchSessions(since);
  if (!records || records.length === 0) return [];
  const [stored, logs] = await Promise.all([
    database
      .get<WatchSessionModel>('watch_sessions')
      .query(Q.where('id', Q.oneOf(records.map((record) => record.id))))
      .fetch(),
    database
      .get<WorkoutLogModel>('workout_logs')
      .query(Q.where('deleted', false), Q.where('started_at', Q.notEq(null)), Q.where('ended_at', Q.notEq(null)))
      .fetch(),
  ]);
  const byId = new Map(stored.map((row) => [row.id, row]));
  const plans: WatchPlan[] = [];
  for (const record of records) {
    const span = { start: record.start.getTime(), end: record.end.getTime() };
    const linked = logs.find((log) => {
      const workout = { start: log.startedAt!.getTime(), end: log.endedAt!.getTime() };
      const shared = overlapSec(span, workout);
      const shorter = Math.min(span.end - span.start, workout.end - workout.start) / 1000;
      return shorter > 0 && shared >= 0.5 * shorter;
    });
    const existing = byId.get(record.id);
    const fresh = !existing || Date.now() - record.end.getTime() < REMEASURE_MS;
    const measures = fresh ? ((await measureSession(record.start, record.end).catch(() => undefined)) ?? null) : null;
    // Never asks: only when Android already lets NEXUS read it.
    const route = existing?.routeJson || linked ? null : await readSessionRoute(record.id);
    plans.push({ record, linkedWorkoutId: linked?.id ?? null, measures, route });
  }
  return plans;
}

// Inside the database writer.
async function applyWatchSessions(plans: WatchPlan[]): Promise<void> {
  const collection = database.get<WatchSessionModel>('watch_sessions');
  for (const { record, linkedWorkoutId, measures, route } of plans) {
    const existing = await collection.find(record.id).catch(() => null);
    const fill = (row: WatchSessionModel): void => {
      row.date = localDayKey(record.start);
      row.startAt = record.start;
      row.endAt = record.end;
      row.kind = record.kind;
      row.exerciseType = record.exerciseType;
      row.title = record.title;
      row.source = record.source;
      row.linkedWorkoutId = linkedWorkoutId;
      if (measures) {
        row.avgHeartRate = measures.avgHeartRate;
        row.maxHeartRate = measures.maxHeartRate;
        row.distanceM = measures.distanceM;
        row.elevationM = measures.elevationM;
        row.activeKcal = measures.activeKcal;
        row.steps = measures.steps;
      }
      if (route) {
        row.routeJson = JSON.stringify(route);
        row.routePushed = false;
      }
      row.updatedAt = new Date();
    };
    if (existing) {
      await existing.update(fill);
    } else {
      await collection.create((row) => {
        row._raw.id = record.id;
        row.avgHeartRate = null;
        row.maxHeartRate = null;
        row.distanceM = null;
        row.elevationM = null;
        row.activeKcal = null;
        row.steps = null;
        row.routeJson = null;
        row.routePushed = null;
        row.syncKey = '';
        row.pendingSync = false;
        row.deleted = false;
        fill(row);
      });
    }
  }
}

// The last days' workouts, and any whose route the PC doesn't have yet (sent
// once: a route is a few hundred points).
async function sessionsToPush(): Promise<{ sessions: WatchSessionInput[]; withRoute: string[] }> {
  const since = localDayKey(new Date(Date.now() - (DAYS - 1) * 86_400_000));
  const rows = await database
    .get<WatchSessionModel>('watch_sessions')
    .query(Q.where('deleted', Q.notEq(true)), Q.or(Q.where('date', Q.gte(since)), Q.where('route_pushed', false)))
    .fetch();
  const withRoute: string[] = [];
  const sessions = rows.map((row): WatchSessionInput => {
    let route: RoutePoint[] | null | undefined;
    if (row.routeJson && row.routePushed === false) {
      try {
        route = JSON.parse(row.routeJson) as RoutePoint[];
        withRoute.push(row.id);
      } catch {
        route = undefined;
      }
    }
    return {
      id: row.id,
      date: row.date,
      startAt: row.startAt.toISOString(),
      endAt: row.endAt.toISOString(),
      kind: row.kind,
      exerciseType: row.exerciseType,
      title: row.title,
      source: row.source,
      avgHeartRate: row.avgHeartRate,
      maxHeartRate: row.maxHeartRate,
      distanceM: row.distanceM,
      elevationM: row.elevationM,
      activeKcal: row.activeKcal,
      steps: row.steps,
      linkedWorkoutId: row.linkedWorkoutId,
      // Absent: the PC keeps the one it has.
      ...(route ? { route } : {}),
    } as WatchSessionInput;
  });
  return { sessions, withRoute };
}

async function markRoutesPushed(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await database.write(async () => {
    const rows = await database
      .get<WatchSessionModel>('watch_sessions')
      .query(Q.where('id', Q.oneOf(ids)))
      .fetch();
    for (const row of rows) {
      await row.update((r) => {
        r.routePushed = true;
      });
    }
  });
}
