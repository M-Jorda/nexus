import { database } from '../offline/database';

// Mel, 2026-09-30 ("le widget calendrier est vraiment lent"): a release build
// doesn't write console.log to logcat, so each widget action's time is kept
// on the phone (the last 20) and shown at the bottom of Réglages. `jsUpMs`
// close to `ms` means Android started NEXUS just for this action (cold start).
const KEY = 'widget.timings';
const KEEP = 20;

export interface WidgetTiming {
  at: number;
  action: string;
  ms: number;
  jsUpMs: number;
}

export async function recordWidgetTiming(timing: WidgetTiming): Promise<void> {
  try {
    const list = await readWidgetTimings();
    await database.localStorage.set(KEY, JSON.stringify([...list, timing].slice(-KEEP)));
  } catch {
    // A diagnostic never breaks the widget.
  }
}

export async function readWidgetTimings(): Promise<WidgetTiming[]> {
  try {
    const raw = await database.localStorage.get<string>(KEY);
    return raw ? (JSON.parse(raw) as WidgetTiming[]) : [];
  } catch {
    return [];
  }
}
