import type { BodyValues } from '../health/body-rules';
import { Platform, TurboModuleRegistry } from 'react-native';
import type { DailyActivityInput, PutDailyActivityRequest, RoutePoint, WatchSessionKind } from '@nexus/types';
import { simplifyRoute } from './route';
import { L } from '../i18n';

// Story 13.2 — Android Health Connect, where Mi Fitness / Zepp (Mel's
// Xiaomi/Amazfit watch) and most watches publish their data. The native
// module only exists from the EAS build that added the config plugin: it is
// required lazily and every call degrades to "unavailable" without it.
type HealthConnect = typeof import('react-native-health-connect');

function load(): HealthConnect | null {
  if (Platform.OS !== 'android') {
    return null;
  }
  try {
    return require('react-native-health-connect') as HealthConnect;
  } catch {
    return null;
  }
}

export type HealthStatus = 'unsupported' | 'not-installed' | 'update-required' | 'available';

// Why Health Connect isn't available, for the settings screen: whether the
// installed app binary contains the native module (it only comes with a
// rebuilt APK — Metro can't add it), and the underlying error.
export async function healthDiagnostic(): Promise<string> {
  if (Platform.OS !== 'android') {
    return L().energie.diagnostic.androidOnly;
  }
  const native = TurboModuleRegistry.get('HealthConnect') !== null;
  let error = '';
  try {
    const hc = require('react-native-health-connect') as HealthConnect;
    await hc.getSdkStatus();
  } catch (err) {
    error = err instanceof Error ? err.message.split('\n')[0]! : String(err);
  }
  return `${L().energie.diagnostic.module(native)}${error ? ` · ${error}` : ''}`;
}

const HEALTH_PERMISSIONS = [
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'ActiveCaloriesBurned' },
  { accessType: 'read', recordType: 'TotalCaloriesBurned' },
  { accessType: 'read', recordType: 'HeartRate' },
  { accessType: 'read', recordType: 'RestingHeartRate' },
  { accessType: 'read', recordType: 'SleepSession' },
  { accessType: 'read', recordType: 'Weight' },
  // Mel, 2026-09-30: the watch's own workout (its time span) for a session's
  // heart rate.
  { accessType: 'read', recordType: 'ExerciseSession' },
  // Mel, 2026-09-30: the rest of what Mi Fitness publishes.
  { accessType: 'read', recordType: 'Distance' },
  { accessType: 'read', recordType: 'ElevationGained' },
  { accessType: 'read', recordType: 'OxygenSaturation' },
  // Mel, 2026-11-03: the Renpho scale's body composition (health/body-composition.ts).
  { accessType: 'read', recordType: 'BodyFat' },
  { accessType: 'read', recordType: 'LeanBodyMass' },
  { accessType: 'read', recordType: 'BoneMass' },
  { accessType: 'read', recordType: 'BodyWaterMass' },
  { accessType: 'read', recordType: 'BasalMetabolicRate' },
] as const;

export async function healthStatus(): Promise<HealthStatus> {
  const hc = load();
  if (!hc) {
    return 'unsupported';
  }
  try {
    const status = await hc.getSdkStatus();
    if (status === hc.SdkAvailabilityStatus.SDK_AVAILABLE) {
      return 'available';
    }
    return status === hc.SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED
      ? 'update-required'
      : 'not-installed';
  } catch {
    // Native module not linked (an app build from before Story 13.2).
    return 'unsupported';
  }
}

// Asks for read access; true when at least one data type was granted.
export async function requestHealthAccess(): Promise<boolean> {
  const hc = load();
  if (!hc || !(await hc.initialize())) {
    return false;
  }
  const granted = await hc.requestPermission([...HEALTH_PERMISSIONS]);
  return granted.length > 0;
}

// Asks only when a permission added since (ExerciseSession, 2026-09-30) is
// missing — from a tap, never in the background.
export async function ensureHealthAccess(): Promise<void> {
  const hc = load();
  if (!hc || !(await hc.initialize())) return;
  try {
    const granted = await hc.getGrantedPermissions();
    const has = (recordType: string) =>
      granted.some((permission) => permission.accessType === 'read' && permission.recordType === recordType);
    if (HEALTH_PERMISSIONS.every((permission) => has(permission.recordType))) return;
    await hc.requestPermission([...HEALTH_PERMISSIONS]);
  } catch {
    // The reading below simply lacks what was refused.
  }
}

export function openHealthSettings(): void {
  load()?.openHealthConnectSettings();
}

const pad = (value: number) => String(value).padStart(2, '0');
const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

// One aggregate: null when no app published this type that day (an
// aggregate of nothing is 0, which must not read as "0 steps"); undefined
// when it couldn't be read (permission revoked, rate limit) — then the field
// isn't sent and the server keeps what it has.
async function aggregate<T>(
  hc: HealthConnect,
  recordType: Parameters<HealthConnect['aggregateRecord']>[0]['recordType'],
  start: Date,
  end: Date,
  pick: (result: never) => T,
): Promise<T | null | undefined> {
  try {
    const result = await hc.aggregateRecord({
      recordType,
      timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end.toISOString() },
    });
    return result.dataOrigins.length === 0 ? null : pick(result as never);
  } catch {
    return undefined;
  }
}

// Rounded, and dropped (null) outside the server's bounds — a glitched
// off-wrist reading must not get the whole push rejected.
function bounded(value: number | null | undefined, min: number, max: number): number | null | undefined {
  if (value === null || value === undefined) {
    return value;
  }
  const rounded = Math.round(value);
  return rounded >= min && rounded <= max ? rounded : null;
}

// Mel, 2026-10-01 and 2026-10-03 (38,000 then 34,000 steps shown for 13,000
// and 15,600 walked, right a few minutes later): Health Connect's total only
// removes the overlap between apps, not within one — a step record written
// twice by the same app (a resync) counts twice. Each record's steps are
// spread over its minutes and each minute keeps its highest figure, so a
// walk counts once however many records cover it.
export interface StepsSource {
  origin: string;
  // Its records' plain sum, and once its own overlaps are removed.
  raw: number;
  steps: number;
}

export interface StepsReading {
  byDay: Map<string, number>;
  // Today's steps per app, shown under Données santé.
  todaySources: StepsSource[];
}

const MINUTE_MS = 60_000;
// Mel, 2026-11-11 (31,005 steps sent at 10:38 for 1,973 m walked; and
// « il arrive que l'appli prenne plusieurs centaines voire milliers de pas
// d'un coup, sans que ce soit une erreur »): a burst of steps is no error —
// the watch hands them over in batches — so no record is thrown out for its
// pace. The day's steps are checked against its distance instead (below).
const MAX_STEPS_OVER_DISTANCE = 1.6;
const DEFAULT_STRIDE_M = 0.7;

// Mel's stride, from the days where steps and distance agree (median).
function usualStride(days: DailyActivityInput[], except: string): number {
  const strides = days
    .filter((day) => day.date !== except && (day.steps ?? 0) >= 2_000 && (day.distanceM ?? 0) >= 1_000)
    .map((day) => day.distanceM! / day.steps!)
    .filter((stride) => stride >= 0.3 && stride <= 1.2)
    .sort((a, b) => a - b);
  return strides.length >= 3 ? strides[Math.floor(strides.length / 2)]! : DEFAULT_STRIDE_M;
}

// Steps far beyond what the day's distance allows at Mel's stride: what the
// distance says. Without a distance, the steps as read.
function stepsCheckedByDistance(days: DailyActivityInput[]): Map<string, number> {
  const capped = new Map<string, number>();
  for (const day of days) {
    if (typeof day.steps !== 'number' || typeof day.distanceM !== 'number' || day.distanceM <= 0) continue;
    const expected = Math.round(day.distanceM / usualStride(days, day.date));
    if (day.steps > expected * MAX_STEPS_OVER_DISTANCE && day.steps - expected > 1_000) {
      capped.set(day.date, day.steps);
      day.steps = expected;
    }
  }
  return capped;
}

// Each minute keeps its highest share; minutes after `nowMs` (a record
// stamped over the whole day ahead) don't count.
function addPerMinute(
  minutes: Map<number, number>,
  startMs: number,
  endMs: number,
  count: number,
  nowMs = Date.now(),
): void {
  const first = Math.floor(startMs / MINUTE_MS);
  const last = Math.max(first, Math.ceil(endMs / MINUTE_MS) - 1);
  const share = count / (last - first + 1);
  const lastPast = Math.min(last, Math.floor(nowMs / MINUTE_MS));
  for (let minute = first; minute <= lastPast; minute += 1) {
    minutes.set(minute, Math.max(minutes.get(minute) ?? 0, share));
  }
}

function sumPerDay(minutes: Map<number, number>): Map<string, number> {
  const days = new Map<string, number>();
  for (const [minute, steps] of minutes) {
    const key = dateKey(new Date(minute * MINUTE_MS));
    days.set(key, (days.get(key) ?? 0) + steps);
  }
  return days;
}

async function readStepsDeduped(hc: HealthConnect, from: Date, to: Date): Promise<StepsReading | undefined> {
  const all = new Map<number, number>();
  const perOrigin = new Map<string, { minutes: Map<number, number>; raw: number }>();
  const todayKey = dateKey(new Date());
  try {
    let pageToken: string | undefined;
    do {
      const page = await hc.readRecords('Steps', {
        timeRangeFilter: { operator: 'between', startTime: from.toISOString(), endTime: to.toISOString() },
        pageToken,
      });
      for (const record of page.records) {
        const start = Date.parse(record.startTime);
        const end = Date.parse(record.endTime);
        if (!Number.isFinite(start) || !Number.isFinite(end) || !(record.count > 0)) continue;
        addPerMinute(all, start, end, record.count);
        if (dateKey(new Date(start)) !== todayKey && dateKey(new Date(end)) !== todayKey) continue;
        const origin = record.metadata?.dataOrigin ?? '?';
        const own = perOrigin.get(origin) ?? { minutes: new Map(), raw: 0 };
        addPerMinute(own.minutes, start, end, record.count);
        own.raw += record.count;
        perOrigin.set(origin, own);
      }
      pageToken = page.pageToken || undefined;
    } while (pageToken);
  } catch {
    return undefined;
  }
  return {
    byDay: sumPerDay(all),
    todaySources: [...perOrigin].map(([origin, own]) => ({
      origin,
      raw: Math.round(own.raw),
      steps: Math.round(sumPerDay(own.minutes).get(todayKey) ?? 0),
    })),
  };
}

// Health Connect's total unless the records, overlaps removed, give less
// (then the total counted something twice). Unreadable records: the total.
function dedupedSteps(total: number | null | undefined, deduped: number | undefined): number | null | undefined {
  if (typeof total !== 'number' || deduped === undefined) return total;
  return Math.min(total, deduped);
}

// The last reading's steps for today, per app, and Health Connect's own
// total (read by health-sync.ts for its log).
// cappedFrom: today's steps as read, when the distance overruled them.
let lastStepsCheck: { aggregate: number | null; sources: StepsSource[]; cappedFrom?: number } | null = null;

export function lastStepsReading(): { aggregate: number | null; sources: StepsSource[]; cappedFrom?: number } | null {
  return lastStepsCheck;
}

// The last `days` local days (today included), aggregated per day, plus the
// scale's weigh-ins (the day's last one).
export async function readDailyHealth(days = 14): Promise<PutDailyActivityRequest | null> {
  const hc = load();
  if (!hc || !(await hc.initialize())) {
    return null;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const result: DailyActivityInput[] = [];
  const firstDay = new Date(today);
  firstDay.setDate(today.getDate() - (days - 1));
  const nights = await readNights(hc, new Date(firstDay.getTime() - 6 * 3_600_000), new Date());
  const stepsRead = await readStepsDeduped(hc, firstDay, new Date());
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const start = new Date(today);
    start.setDate(today.getDate() - offset);
    const end = new Date(start);
    end.setDate(start.getDate() + 1);
    // A night belongs to the day you wake up: from 18:00 the evening before.
    const sleepStart = new Date(start.getTime() - 6 * 3_600_000);
    const sleepEnd = new Date(start.getTime() + 18 * 3_600_000);

    const [steps, active, total, resting, minHeartRate, sleepSeconds, distance, elevation] = await Promise.all([
      aggregate(hc, 'Steps', start, end, (r: { COUNT_TOTAL: number }) => r.COUNT_TOTAL),
      aggregate(
        hc,
        'ActiveCaloriesBurned',
        start,
        end,
        (r: { ACTIVE_CALORIES_TOTAL: { inKilocalories: number } }) => r.ACTIVE_CALORIES_TOTAL.inKilocalories,
      ),
      aggregate(
        hc,
        'TotalCaloriesBurned',
        start,
        end,
        (r: { ENERGY_TOTAL: { inKilocalories: number } }) => r.ENERGY_TOTAL.inKilocalories,
      ),
      aggregate(hc, 'RestingHeartRate', start, end, (r: { BPM_AVG: number }) => r.BPM_AVG),
      aggregate(hc, 'HeartRate', start, end, (r: { BPM_MIN: number }) => r.BPM_MIN),
      aggregate(
        hc,
        'SleepSession',
        sleepStart,
        sleepEnd,
        (r: { SLEEP_DURATION_TOTAL: number }) => r.SLEEP_DURATION_TOTAL,
      ),
      aggregate(hc, 'Distance', start, end, (r: { DISTANCE: { inMeters: number } }) => r.DISTANCE.inMeters),
      aggregate(
        hc,
        'ElevationGained',
        start,
        end,
        (r: { ELEVATION_GAINED_TOTAL: { inMeters: number } }) => r.ELEVATION_GAINED_TOTAL.inMeters,
      ),
    ]);
    if (offset === 0) {
      lastStepsCheck = {
        aggregate: typeof steps === 'number' ? Math.round(steps) : null,
        sources: stepsRead?.todaySources ?? [],
      };
    }
    // undefined (unreadable) keeps what the server has; null: no data.
    const night = nights === undefined ? undefined : (nights.get(dateKey(start)) ?? null);
    const fields: Omit<DailyActivityInput, 'date'> = {
      steps: bounded(dedupedSteps(steps, stepsRead?.byDay.get(dateKey(start))), 0, 200_000),
      activeKcal: bounded(active, 0, 20_000),
      totalKcal: bounded(total, 0, 30_000),
      // Watches that publish no resting value: the day's lowest reading.
      restingHeartRate: bounded(resting ?? minHeartRate, 20, 250),
      sleepMinutes: bounded(sleepSeconds == null ? sleepSeconds : sleepSeconds / 60, 0, 1_440),
      distanceM: bounded(distance, 0, 300_000),
      elevationM: bounded(elevation, 0, 10_000),
      deepSleepMinutes: night === undefined ? undefined : bounded(night?.deep ?? null, 0, 1_440),
      remSleepMinutes: night === undefined ? undefined : bounded(night?.rem ?? null, 0, 1_440),
      lightSleepMinutes: night === undefined ? undefined : bounded(night?.light ?? null, 0, 1_440),
      awakeMinutes: night === undefined ? undefined : bounded(night?.awake ?? null, 0, 1_440),
      spo2Avg: night === undefined ? undefined : spo2(night?.spo2Avg ?? null),
      spo2Min: night === undefined ? undefined : spo2(night?.spo2Min ?? null),
    };
    // Unread fields are left out (the server keeps them).
    const day: DailyActivityInput = {
      date: dateKey(start),
      ...Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)),
    };
    if (Object.values(fields).some((value) => value !== null && value !== undefined)) {
      result.push(day);
    }
  }

  const weights = new Map<string, number>();
  try {
    const start = new Date(today);
    start.setDate(today.getDate() - (days - 1));
    const { records } = await hc.readRecords('Weight', {
      timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: new Date().toISOString() },
    });
    for (const record of [...records].sort((a, b) => a.time.localeCompare(b.time))) {
      const kg = Math.round(record.weight.inKilograms * 10) / 10;
      if (kg > 0 && kg <= 500) {
        weights.set(dateKey(new Date(record.time)), kg);
      }
    }
  } catch {
    // No weight access / no scale: activity only.
  }
  const capped = stepsCheckedByDistance(result);
  const todayCapped = capped.get(dateKey(today));
  if (lastStepsCheck && todayCapped !== undefined) lastStepsCheck.cappedFrom = todayCapped;
  return { days: result, weights: [...weights].map(([date, weightKg]) => ({ date, weightKg })) };
}

// Blood oxygen in %, one decimal, within what the server accepts.
function spo2(value: number | null): number | null {
  if (value === null) return null;
  const rounded = Math.round(value * 10) / 10;
  return rounded >= 50 && rounded <= 100 ? rounded : null;
}

// Mel, 2026-09-30 — sleep stages (Health Connect's codes) → minutes.
const STAGE_AWAKE = [1, 3, 7];
const STAGE_LIGHT = 4;
const STAGE_DEEP = 5;
const STAGE_REM = 6;

interface Night {
  deep: number | null;
  rem: number | null;
  light: number | null;
  awake: number | null;
  spo2Avg: number | null;
  spo2Min: number | null;
}

// Every night between `from` and `to` by the day it ends (the morning you
// wake up, as the sleep length): its stages, and the blood oxygen measured
// while asleep. undefined: not readable (permission, no Health Connect).
async function readNights(hc: HealthConnect, from: Date, to: Date): Promise<Map<string, Night> | undefined> {
  const range = { operator: 'between' as const, startTime: from.toISOString(), endTime: to.toISOString() };
  let sessions: Array<{
    startTime: string;
    endTime: string;
    stages?: Array<{ startTime: string; endTime: string; stage: number }>;
  }>;
  try {
    sessions = (await hc.readRecords('SleepSession', { timeRangeFilter: range })).records;
  } catch {
    return undefined;
  }
  const oxygen: Array<{ time: number; percentage: number }> = [];
  try {
    let pageToken: string | undefined;
    do {
      const page = await hc.readRecords('OxygenSaturation', { timeRangeFilter: range, pageToken });
      for (const record of page.records) oxygen.push({ time: Date.parse(record.time), percentage: record.percentage });
      pageToken = page.pageToken || undefined;
    } while (pageToken);
  } catch {
    // No oxygen access: stages only.
  }
  const nights = new Map<string, Night & { spo2: number[] }>();
  for (const session of sessions) {
    const key = dateKey(new Date(session.endTime));
    const night = nights.get(key) ?? {
      deep: null,
      rem: null,
      light: null,
      awake: null,
      spo2Avg: null,
      spo2Min: null,
      spo2: [],
    };
    for (const stage of session.stages ?? []) {
      const minutes = (Date.parse(stage.endTime) - Date.parse(stage.startTime)) / 60_000;
      if (!(minutes > 0)) continue;
      if (stage.stage === STAGE_DEEP) night.deep = (night.deep ?? 0) + minutes;
      else if (stage.stage === STAGE_REM) night.rem = (night.rem ?? 0) + minutes;
      else if (stage.stage === STAGE_LIGHT) night.light = (night.light ?? 0) + minutes;
      else if (STAGE_AWAKE.includes(stage.stage)) night.awake = (night.awake ?? 0) + minutes;
    }
    const start = Date.parse(session.startTime);
    const end = Date.parse(session.endTime);
    for (const reading of oxygen) {
      if (reading.time >= start && reading.time <= end && reading.percentage > 0) night.spo2.push(reading.percentage);
    }
    nights.set(key, night);
  }
  const result = new Map<string, Night>();
  for (const [key, { spo2: readings, ...night }] of nights) {
    result.set(key, {
      ...night,
      spo2Avg: readings.length > 0 ? readings.reduce((sum, value) => sum + value, 0) / readings.length : null,
      spo2Min: readings.length > 0 ? Math.min(...readings) : null,
    });
  }
  return result;
}

// Readings further apart than this leave a hole (watch off, sync gap).
const COVERED_GAP_SEC = 60;
// A watch outside its workout mode reads every few minutes: regular readings
// up to this far apart still follow the session (Mel, 2026-09-30).
const SPARSE_GAP_SEC = 600;

export interface SessionHeartRate {
  avgBpm: number;
  maxBpm: number;
  count: number;
  // Typical spacing of the readings, and the longest hole (watch off, sync
  // gap): tells whether they are dense enough to judge a session's intensity.
  medianGapSec: number | null;
  maxGapSec: number | null;
  // Time actually covered: the gaps of a minute or less between readings.
  coveredSec: number;
  // The same with sparse readings allowed (gaps up to 10 min).
  sparseCoveredSec: number;
  // The apps that wrote them (package names).
  sources: string[];
}

// Mel, 2026-09-28 — the heart-rate readings between a session's start and
// end, to see what the watch really publishes before using them for the
// session's calories. null: none; undefined: not readable (no Health
// Connect, permission refused).
export async function readSessionHeartRate(start: Date, end: Date): Promise<SessionHeartRate | null | undefined> {
  const hc = load();
  try {
    if (!hc || !(await hc.initialize())) {
      return undefined;
    }
    const samples: { time: number; bpm: number }[] = [];
    const sources = new Set<string>();
    let pageToken: string | undefined;
    do {
      const page = await hc.readRecords('HeartRate', {
        timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end.toISOString() },
        pageToken,
      });
      for (const record of page.records) {
        if (record.metadata?.dataOrigin) sources.add(record.metadata.dataOrigin);
        for (const sample of record.samples) {
          const time = Date.parse(sample.time);
          if (time >= start.getTime() && time <= end.getTime() && sample.beatsPerMinute > 20) {
            samples.push({ time, bpm: sample.beatsPerMinute });
          }
        }
      }
      pageToken = page.pageToken || undefined;
    } while (pageToken);
    if (samples.length === 0) {
      return null;
    }
    samples.sort((a, b) => a.time - b.time);
    const gaps = samples.slice(1).map((sample, index) => (sample.time - samples[index]!.time) / 1000);
    const sortedGaps = [...gaps].sort((a, b) => a - b);
    return {
      avgBpm: Math.round(samples.reduce((sum, sample) => sum + sample.bpm, 0) / samples.length),
      maxBpm: Math.round(Math.max(...samples.map((sample) => sample.bpm))),
      count: samples.length,
      medianGapSec: sortedGaps.length ? Math.round(sortedGaps[Math.floor(sortedGaps.length / 2)]!) : null,
      maxGapSec: sortedGaps.length ? Math.round(sortedGaps[sortedGaps.length - 1]!) : null,
      coveredSec: Math.round(gaps.filter((gap) => gap <= COVERED_GAP_SEC).reduce((sum, gap) => sum + gap, 0)),
      sparseCoveredSec: Math.round(gaps.filter((gap) => gap <= SPARSE_GAP_SEC).reduce((sum, gap) => sum + gap, 0)),
      sources: [...sources],
    };
  } catch {
    return undefined;
  }
}

export interface WatchSession {
  start: Date;
  end: Date;
  title: string | null;
  // Seconds shared with the session asked about.
  overlapSec: number;
  source: string | null;
}

// Mel, 2026-09-30 — the workout the watch recorded itself (Mi Fitness'
// "physical training") that overlaps a NEXUS session the most. null: none;
// undefined: not readable (permission not granted yet).
export async function readWatchSession(start: Date, end: Date): Promise<WatchSession | null | undefined> {
  const hc = load();
  try {
    if (!hc || !(await hc.initialize())) return undefined;
    const margin = 3 * 3_600_000;
    const { records } = await hc.readRecords('ExerciseSession', {
      timeRangeFilter: {
        operator: 'between',
        startTime: new Date(start.getTime() - margin).toISOString(),
        endTime: new Date(end.getTime() + margin).toISOString(),
      },
    });
    let best: WatchSession | null = null;
    for (const record of records) {
      const from = new Date(record.startTime);
      const to = new Date(record.endTime);
      const overlapSec = (Math.min(to.getTime(), end.getTime()) - Math.max(from.getTime(), start.getTime())) / 1000;
      if (overlapSec > 0 && (!best || overlapSec > best.overlapSec)) {
        best = {
          start: from,
          end: to,
          title: record.title ?? null,
          overlapSec: Math.round(overlapSec),
          source: record.metadata?.dataOrigin ?? null,
        };
      }
    }
    return best;
  } catch {
    return undefined;
  }
}

// Health Connect's own heart-rate figures over a span (it clips the watch's
// series to the span itself). null: no reading; undefined: not readable.
export async function aggregateHeartRate(
  start: Date,
  end: Date,
): Promise<{ avgBpm: number; maxBpm: number; count: number } | null | undefined> {
  const hc = load();
  try {
    if (!hc || !(await hc.initialize())) return undefined;
    const result = await hc.aggregateRecord({
      recordType: 'HeartRate',
      timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end.toISOString() },
    });
    if (result.dataOrigins.length === 0 || !result.MEASUREMENTS_COUNT) return null;
    return { avgBpm: Math.round(result.BPM_AVG), maxBpm: Math.round(result.BPM_MAX), count: result.MEASUREMENTS_COUNT };
  } catch {
    return undefined;
  }
}

// Mel, 2026-09-30 — the watch's own workouts (Health Connect's exercise
// types → NEXUS's kinds).
const KIND_BY_TYPE: Record<number, WatchSessionKind> = {
  79: 'walk',
  56: 'run',
  57: 'run',
  8: 'bike',
  9: 'bike',
  37: 'hike',
  73: 'swim',
  74: 'swim',
};

export interface WatchSessionRecord {
  id: string;
  start: Date;
  end: Date;
  exerciseType: number;
  kind: WatchSessionKind;
  title: string | null;
  source: string | null;
}

// The watch's workouts between `from` and now. undefined: not readable.
export async function readWatchSessions(from: Date): Promise<WatchSessionRecord[] | undefined> {
  const hc = load();
  try {
    if (!hc || !(await hc.initialize())) return undefined;
    const sessions: WatchSessionRecord[] = [];
    let pageToken: string | undefined;
    do {
      const page = await hc.readRecords('ExerciseSession', {
        timeRangeFilter: { operator: 'between', startTime: from.toISOString(), endTime: new Date().toISOString() },
        pageToken,
      });
      for (const record of page.records) {
        const id = record.metadata?.id;
        if (!id) continue;
        sessions.push({
          id,
          start: new Date(record.startTime),
          end: new Date(record.endTime),
          exerciseType: record.exerciseType,
          kind: KIND_BY_TYPE[record.exerciseType] ?? 'other',
          title: record.title ?? null,
          source: record.metadata?.dataOrigin ?? null,
        });
      }
      pageToken = page.pageToken || undefined;
    } while (pageToken);
    return sessions;
  } catch {
    return undefined;
  }
}

export interface SessionMeasures {
  avgHeartRate: number | null;
  maxHeartRate: number | null;
  distanceM: number | null;
  elevationM: number | null;
  activeKcal: number | null;
  steps: number | null;
}

// What Health Connect adds up over a workout's span (null when nothing).
export async function measureSession(start: Date, end: Date): Promise<SessionMeasures | undefined> {
  const hc = load();
  if (!hc || !(await hc.initialize())) return undefined;
  const [heartRate, distance, elevation, active, steps] = await Promise.all([
    aggregateHeartRate(start, end),
    aggregate(hc, 'Distance', start, end, (r: { DISTANCE: { inMeters: number } }) => r.DISTANCE.inMeters),
    aggregate(
      hc,
      'ElevationGained',
      start,
      end,
      (r: { ELEVATION_GAINED_TOTAL: { inMeters: number } }) => r.ELEVATION_GAINED_TOTAL.inMeters,
    ),
    aggregate(
      hc,
      'ActiveCaloriesBurned',
      start,
      end,
      (r: { ACTIVE_CALORIES_TOTAL: { inKilocalories: number } }) => r.ACTIVE_CALORIES_TOTAL.inKilocalories,
    ),
    aggregate(hc, 'Steps', start, end, (r: { COUNT_TOTAL: number }) => r.COUNT_TOTAL),
  ]);
  const plausibleHeartRate =
    heartRate && heartRate.avgBpm >= 30 && heartRate.avgBpm <= 230 && heartRate.maxBpm <= 250 ? heartRate : null;
  return {
    avgHeartRate: plausibleHeartRate?.avgBpm ?? null,
    maxHeartRate: plausibleHeartRate?.maxBpm ?? null,
    distanceM: bounded(distance ?? null, 0, 1_000_000) ?? null,
    elevationM: bounded(elevation ?? null, 0, 20_000) ?? null,
    activeKcal: bounded(active ?? null, 0, 20_000) ?? null,
    steps: bounded(steps ?? null, 0, 200_000) ?? null,
  };
}

// The altitude comes typed as { value, unit } but read back as { inMeters }:
// either is taken.
type Altitude = { inMeters?: number; value?: number; unit?: string };
const METRES_PER_UNIT: Record<string, number> = {
  meters: 1,
  kilometers: 1000,
  miles: 1609.344,
  feet: 0.3048,
  inches: 0.0254,
};

function altitudeM(altitude: Altitude | undefined): number | undefined {
  if (!altitude) return undefined;
  if (typeof altitude.inMeters === 'number') return altitude.inMeters;
  const factor = altitude.unit ? METRES_PER_UNIT[altitude.unit] : undefined;
  return typeof altitude.value === 'number' && factor !== undefined ? altitude.value * factor : undefined;
}

type Located = { latitude: number; longitude: number; altitude?: unknown };
const toRoute = (points: Located[]): RoutePoint[] =>
  simplifyRoute(
    points.map((point) => {
      const alt = altitudeM(point.altitude as Altitude | undefined);
      return { lat: point.latitude, lng: point.longitude, ...(alt !== undefined ? { alt } : {}) };
    }),
  );

// The route, when Android already lets NEXUS read it (never asks). null: no
// route, or not allowed yet.
export async function readSessionRoute(id: string): Promise<RoutePoint[] | null> {
  const hc = load();
  try {
    if (!hc || !(await hc.initialize())) return null;
    const record = await hc.readRecord('ExerciseSession', id);
    const route = record.exerciseRoute;
    // 0: DATA (1: none, 2: consent required).
    return route && route.type === 0 && route.route.length > 1 ? toRoute(route.route) : null;
  } catch {
    return null;
  }
}

// Asks Mel (Health Connect's own dialog) for one workout's route — from a
// tap only. null: refused, or no route.
export async function requestSessionRoute(id: string): Promise<RoutePoint[] | null> {
  const hc = load();
  try {
    if (!hc || !(await hc.initialize())) return null;
    const points = await hc.requestExerciseRoute(id);
    return points && points.length > 1 ? toRoute(points) : null;
  } catch {
    return null;
  }
}

// Mel, 2026-11-03 — the Renpho scale through Health Connect: weight, body
// fat %, lean mass, bone mass, body water (a mass there, turned into % of the
// same weigh-in) and resting metabolism, each with its time. undefined: not
// readable (no Health Connect, permission refused).
export async function readBodyFromHealth(
  days: number,
): Promise<Array<{ date: string; at: string; values: BodyValues }> | undefined> {
  const hc = load();
  if (!hc || !(await hc.initialize())) return undefined;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const range = { operator: 'between' as const, startTime: start.toISOString(), endTime: new Date().toISOString() };
  const local = (time: string) => {
    const date = new Date(time);
    return `${dateKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };
  const read = async <T>(recordType: string): Promise<T[]> => {
    try {
      const records: T[] = [];
      let pageToken: string | undefined;
      do {
        const page = (await hc.readRecords(recordType as 'Weight', {
          timeRangeFilter: range,
          pageToken,
        })) as unknown as { records: T[]; pageToken?: string };
        records.push(...page.records);
        pageToken = page.pageToken || undefined;
      } while (pageToken);
      return records;
    } catch {
      return [];
    }
  };
  const byTime = new Map<string, BodyValues>();
  const put = (time: string, values: BodyValues) => {
    const at = local(time);
    byTime.set(at, { ...byTime.get(at), ...values });
  };
  for (const r of await read<{ time: string; weight: { inKilograms: number } }>('Weight')) {
    put(r.time, { weightKg: Math.round(r.weight.inKilograms * 10) / 10 });
  }
  for (const r of await read<{ time: string; percentage: number }>('BodyFat')) {
    put(r.time, { fatPct: Math.round(r.percentage * 10) / 10 });
  }
  for (const r of await read<{ time: string; mass: { inKilograms: number } }>('LeanBodyMass')) {
    put(r.time, { fatFreeKg: Math.round(r.mass.inKilograms * 10) / 10 });
  }
  for (const r of await read<{ time: string; mass: { inKilograms: number } }>('BoneMass')) {
    put(r.time, { boneKg: Math.round(r.mass.inKilograms * 10) / 10 });
  }
  const water = await read<{ time: string; mass: { inKilograms: number } }>('BodyWaterMass');
  for (const r of await read<{ time: string; basalMetabolicRate: { inKilocaloriesPerDay: number } }>(
    'BasalMetabolicRate',
  )) {
    put(r.time, { bmrKcal: Math.round(r.basalMetabolicRate.inKilocaloriesPerDay) });
  }
  // Water in % of the weigh-in taken with it (the same minute, else that day's last).
  for (const r of water) {
    const at = local(r.time);
    const weight =
      byTime.get(at)?.weightKg ??
      [...byTime.entries()]
        .filter(([key, values]) => key.slice(0, 10) === at.slice(0, 10) && values.weightKg !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .at(-1)?.[1].weightKg;
    if (weight) put(r.time, { waterPct: Math.round((r.mass.inKilograms / weight) * 1000) / 10 });
  }
  return [...byTime.entries()].map(([at, values]) => ({ date: at.slice(0, 10), at, values }));
}
