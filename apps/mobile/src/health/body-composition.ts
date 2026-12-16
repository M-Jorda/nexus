import { useSyncExternalStore } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { database } from '../offline/database';
import { readBodyFromHealth } from '../lib/health-connect';
import * as Notifications from 'expo-notifications';
import { CHANNEL_ID, KIND, ensureChannel } from '../notifications/reminders';
import { bodyInsights, mergeMeasure, type BodyDay, type BodyValues } from './body-rules';
import { readRenphoImage, type RenphoReading } from './renpho-image';
import { L } from '../i18n';

// Mel, 2026-11-03 — the Renpho scale. Its measures come two ways: Health
// Connect (Renpho → Health Connect, read with the watch's data: weight, body
// fat, lean, bone, water and resting metabolism), and the Renpho app's
// shared images, read by the AI, for the rest (visceral and subcutaneous
// fat, muscle, protein, metabolic age) and the history. Kept on the phone, where every use of
// them is computed (body-rules.ts); Health Connect and the images can always
// be read again.

const KEY = 'body.composition';

let days: Record<string, BodyDay> = {};
let list: BodyDay[] = [];
let loaded: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(): void {
  list = Object.values(days).sort((a, b) => a.date.localeCompare(b.date));
  for (const listener of listeners) listener();
}

export function loadBody(): Promise<void> {
  loaded ??= database.localStorage
    .get<string>(KEY)
    .then((raw) => {
      const parsed = raw ? (JSON.parse(raw as string) as Record<string, BodyDay>) : {};
      days = parsed && typeof parsed === 'object' ? parsed : {};
      publish();
    })
    .catch(() => undefined);
  return loaded;
}

async function save(): Promise<void> {
  publish();
  await database.localStorage.set(KEY, JSON.stringify(days)).catch(() => undefined);
}

function add(measures: Array<{ date: string; at: string; values: BodyValues }>): void {
  for (const measure of measures) mergeMeasure(days, measure.date, measure.at, measure.values);
}

// Called with the watch's reading (offline/health-sync.ts). Never throws.
// The measures found (null: Health Connect unreadable), for « Relire ».
export async function recordBodyFromHealth(daysBack = 60): Promise<number | null> {
  try {
    await loadBody();
    const measures = await readBodyFromHealth(daysBack);
    if (!measures) return null;
    if (measures.length === 0) return 0;
    add(measures);
    await save();
    await warnMuscleLoss().catch(() => undefined);
    return measures.length;
  } catch {
    return null;
  }
}

// « Le coach t'alerte si le muscle baisse pendant un déficit »: a
// notification at most once a week, opening Santé → Poids.
const WARNED_KEY = 'body.muscleWarnedAt';

async function warnMuscleLoss(): Promise<void> {
  const pad = (value: number) => String(value).padStart(2, '0');
  const now = new Date();
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const verdict = bodyInsights(list, today).verdict;
  if (!verdict?.muscleLoss) return;
  const last = await database.localStorage.get<number>(WARNED_KEY).catch(() => null);
  if (typeof last === 'number' && Date.now() - last < 7 * 86_400_000) return;
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  await ensureChannel();
  await Notifications.scheduleNotificationAsync({
    content: {
      title: L().poids.muscleNotice,
      body: verdict.text,
      data: { kind: KIND, url: '/sante?tab=poids' },
    },
    trigger: { channelId: CHANNEL_ID },
  });
  await database.localStorage.set(WARNED_KEY, Date.now());
}

export type ImageOutcome =
  | { kind: 'cancelled' }
  | { kind: 'read'; readings: RenphoReading[]; unreadable: number }
  | { kind: 'failed'; message: string };

// Mel, 2026-11-03 — the Renpho app shares an image, not a CSV: screenshots
// picked from the gallery (several at once for the history), each read by
// the AI. Nothing is kept until Mel confirms (keepReadings).
export async function readRenphoImages(): Promise<ImageOutcome> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: 10,
    base64: true,
    quality: 0.8,
  });
  if (picked.canceled || picked.assets.length === 0) return { kind: 'cancelled' };
  const readings: RenphoReading[] = [];
  let unreadable = 0;
  for (const asset of picked.assets) {
    if (!asset.base64) {
      unreadable++;
      continue;
    }
    try {
      const reading = await readRenphoImage({ base64: asset.base64, mimeType: asset.mimeType ?? 'image/jpeg' });
      if (reading) readings.push(reading);
      else unreadable++;
    } catch (error) {
      if (readings.length === 0 && unreadable === 0 && picked.assets.length === 1) {
        return { kind: 'failed', message: error instanceof Error ? error.message : L().poids.aiNoAnswer };
      }
      unreadable++;
    }
  }
  return { kind: 'read', readings, unreadable };
}

// Kept, with how to take them back (the assistant's « Annuler »).
export async function keepReadings(readings: RenphoReading[]): Promise<() => Promise<void>> {
  await loadBody();
  const touched = [...new Set(readings.map((reading) => reading.date))];
  const before = new Map(
    touched.map((date) => [date, days[date] ? (JSON.parse(JSON.stringify(days[date])) as BodyDay) : null]),
  );
  add(readings);
  await save();
  await warnMuscleLoss().catch(() => undefined);
  return async () => {
    for (const [date, day] of before) {
      if (day) days[date] = day;
      else delete days[date];
    }
    await save();
  };
}

export async function clearBody(): Promise<void> {
  days = {};
  await save();
}

// The scale's resting metabolism of the last two weeks (median), for the
// day's targets (lib/weight-goals.ts::restingKcal); null without one.
export function measuredBmrKcal(today = new Date()): number | null {
  const limit = new Date(today);
  limit.setDate(limit.getDate() - 14);
  const pad = (value: number) => String(value).padStart(2, '0');
  const from = `${limit.getFullYear()}-${pad(limit.getMonth() + 1)}-${pad(limit.getDate())}`;
  const values = list
    .filter((day) => day.date > from)
    .map((day) => day.values.bmrKcal)
    .filter((value): value is number => value !== undefined)
    .sort((a, b) => a - b);
  if (values.length === 0) return null;
  const mid = Math.floor(values.length / 2);
  return Math.round(values.length % 2 ? values[mid]! : (values[mid - 1]! + values[mid]!) / 2);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  void loadBody();
  return () => listeners.delete(listener);
}

export function useBodyDays(): BodyDay[] {
  return useSyncExternalStore(subscribe, () => list);
}

// Read once at launch: the day's targets use the scale's metabolism at once.
void loadBody();
