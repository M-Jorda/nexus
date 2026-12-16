import type { ExerciseTrackingType, WorkoutLog, SectionMode } from '@nexus/types';
import { L } from '../i18n';
import { formatDate, formatNumber } from '../i18n/format';
import { formatLoad as loadWithUnit, loadText } from './units';

// Pure display helpers for the Epic 12 training screens (no React, no DB) so
// they stay testable once a mobile test runner exists. Mel, 2026-11-04 — in
// the language in use (src/i18n).

// "YYYY-MM-DD" (the user's local calendar day) -> local-time Date at midnight.
// Tolerant on purpose: a malformed key (e.g. a full ISO datetime from a
// future API change) must not crash a whole screen through Invalid Date.
function parseDateKey(key: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(key);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const parsed = new Date(key);
  return Number.isNaN(parsed.getTime())
    ? new Date(1970, 0, 1)
    : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

function toDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

// Monday of the date's week (ISO weeks start on Monday), as a date key.
export function weekStartKey(dateKey: string): string {
  const date = parseDateKey(dateKey);
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return toDateKey(date);
}

// "CETTE SEMAINE · 2 séances" / "SEMAINE DU 15 SEPT. · 3 séances".
function weekHeader(weekKey: string, count: number, todayKey: string): string {
  if (weekKey === weekStartKey(todayKey)) {
    return L().sport.format.thisWeek(L().sport.format.sessions(count));
  }
  const monday = parseDateKey(weekKey);
  const sameYear = monday.getFullYear() === parseDateKey(todayKey).getFullYear();
  const day = formatDate(monday, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
  return L().sport.format.weekOf(day.toUpperCase(), L().sport.format.sessions(count));
}

// "lun. 22"
function formatSessionDay(dateKey: string): string {
  return formatDate(parseDateKey(dateKey), { weekday: 'short', day: 'numeric' });
}

// Moved to lib/display.ts (Mel, 2026-11-04), in the language in use.
export { formatShortDate } from './display';

export function autoWorkoutName(dateKey: string): string {
  return L().sport.format.autoName(formatDate(parseDateKey(dateKey), { day: 'numeric', month: 'short' }));
}

// "1 h 04", "58 min", "45 s".
export function formatElapsed(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  if (seconds < 60) {
    return `${seconds} s`;
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes} min`;
  }
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

// Session length, or null when it can't be known (no start or no end).
export function sessionDurationSeconds(workout: Pick<WorkoutLog, 'startedAt' | 'endedAt'>): number | null {
  if (!workout.startedAt || !workout.endedAt) {
    return null;
  }
  return (Date.parse(workout.endedAt) - Date.parse(workout.startedAt)) / 1000;
}

// A session is running when it was started and not ended. Everything else —
// including sessions logged on the web after the fact, with neither time —
// counts as finished (listable, repeatable). One definition for all screens.
export function isInProgress(workout: Pick<WorkoutLog, 'startedAt' | 'endedAt'>): boolean {
  return workout.startedAt !== null && workout.endedAt === null;
}

// Created today but not started yet (the session screen's "Commencer"):
// unfinished too, for the start / resume offers. Other days' sessions with
// no times are sessions logged afterwards (web), i.e. finished.
export function isNotStartedToday(
  workout: Pick<WorkoutLog, 'startedAt' | 'endedAt' | 'date'>,
  todayKey: string,
): boolean {
  return workout.startedAt === null && workout.endedAt === null && workout.date === todayKey;
}

export function isFinished(workout: Pick<WorkoutLog, 'startedAt' | 'endedAt'>): boolean {
  return !isInProgress(workout);
}

const frOneDecimal = (value: number): string => formatNumber(value, 1);
// Up to two decimals, as many as the value needs (« 82,5 », « 1,25 »).
const frNumber = (value: number): string => {
  const rounded = Math.round(value * 100) / 100;
  const tenths = Math.round(rounded * 10);
  return formatNumber(rounded, rounded === Math.round(rounded) ? 0 : Math.abs(tenths - rounded * 10) < 1e-6 ? 1 : 2);
};

function formatDistance(meters: number): string {
  // Round first: 999.6 m must read "1,0 km", not "1000 m".
  const rounded = Math.round(meters);
  return rounded < 1000 ? `${rounded} m` : `${frOneDecimal(meters / 1000)} km`;
}

// "lun. 22 · 1 h 04 · 5 exos" — a cardio-only session shows its total
// distance instead of an exercise count (DL-UX-16).
export function workoutRowMeta(workout: WorkoutLog): string {
  const parts = [formatSessionDay(workout.date)];
  const duration = sessionDurationSeconds(workout);
  if (duration !== null) {
    parts.push(formatElapsed(duration));
  }
  const exercises = workout.exercises;
  const cardioOnly = exercises.length > 0 && exercises.every((entry) => entry.exercise.trackingType === 'DISTANCE');
  if (cardioOnly) {
    const meters = exercises
      .flatMap((entry) => entry.sets)
      .filter((set) => set.completedAt !== null)
      .reduce((total, set) => total + (set.distanceM ?? 0), 0);
    // Nothing completed yet: fall back to the exercise count, like any session.
    parts.push(meters > 0 ? formatDistance(meters) : L().sport.format.exercises(exercises.length));
  } else if (exercises.length > 0) {
    parts.push(L().sport.format.exercises(exercises.length));
  }
  // Mel, 2026-10-06 — its supersets counted too.
  const supersets = new Set(exercises.map((entry) => entry.supersetId).filter(Boolean)).size;
  if (supersets > 0) parts.push(L().sport.format.supersets(supersets));
  return parts.join(' · ');
}

interface WeekGroup<T> {
  weekKey: string;
  header: string;
  workouts: T[];
}

// Sessions grouped by ISO week, groups newest week first, the input order
// kept inside each group (training-repo lists date desc, created_at desc).
// Keyed by week, so an unsorted input can't produce two groups for one week.
// Mel, 2026-11-06: any dated entry (the watch's outings among the sessions).
export function groupByWeek<T extends { date: string }>(workouts: T[], todayKey: string): WeekGroup<T>[] {
  const byWeek = new Map<string, T[]>();
  for (const workout of workouts) {
    const weekKey = weekStartKey(workout.date);
    const group = byWeek.get(weekKey);
    if (group) {
      group.push(workout);
    } else {
      byWeek.set(weekKey, [workout]);
    }
  }
  return [...byWeek.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([weekKey, items]) => ({ weekKey, header: weekHeader(weekKey, items.length, todayKey), workouts: items }));
}

// ---- sets --------------------------------------------------------------

function formatClock(rawSeconds: number): string {
  // Round first: rounding only the seconds part would print "4:60".
  const totalSeconds = Math.round(rawSeconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(hours > 0 ? 2 : 1, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

function formatHold(rawSeconds: number): string {
  const seconds = Math.round(rawSeconds);
  if (seconds < 60) {
    return `${seconds} s`;
  }
  const rest = seconds % 60;
  return rest === 0 ? `${seconds / 60} min` : `${Math.floor(seconds / 60)} min ${String(rest).padStart(2, '0')}`;
}

function formatLoad(weightKg: number): string {
  return weightKg < 0 ? L().sport.format.assisted(loadText(-weightKg)) : `+${loadWithUnit(weightKg)}`;
}

interface SetLike {
  reps: number | null;
  weightKg: number | null;
  durationSec: number | null;
  distanceM: number | null;
  elevationM: number | null;
  variant?: string | null;
  holdSec?: number | null;
}

export function formatWorkoutSet(
  set: SetLike,
  trackingType: ExerciseTrackingType,
  mode: SectionMode = 'standard',
): string {
  // Story 30.2: a warm-up item shows no load or reps; skill work its practice
  // time, best hold and attempts.
  if (mode === 'list') return set.durationSec !== null ? formatHold(set.durationSec) : L().sport.format.done;
  if (mode === 'skill') {
    const parts = [
      set.durationSec !== null ? formatHold(set.durationSec) : null,
      set.holdSec ? L().sport.format.hold(formatHold(set.holdSec)) : null,
      set.reps !== null ? L().sport.format.attempts(set.reps) : null,
    ].filter((part): part is string => part !== null);
    return parts.length > 0 ? parts.join(' · ') : '–';
  }
  return [formatBaseSet(set, trackingType), ...extraParts(set, trackingType)].join(' · ');
}

// Mel, 2026-09-29: the fields added beyond the type's (lib/set-fields.ts).
function extraParts(set: SetLike, trackingType: ExerciseTrackingType): string[] {
  const parts: string[] = [];
  const reps = trackingType === 'WEIGHT_REPS' || trackingType === 'BODYWEIGHT_REPS';
  if (!reps && set.reps !== null) parts.push(`${set.reps} reps`);
  if (trackingType === 'DISTANCE' && set.weightKg) parts.push(formatLoad(set.weightKg));
  if (reps && set.durationSec !== null) parts.push(formatHold(set.durationSec));
  if (trackingType !== 'DISTANCE' && set.distanceM !== null) parts.push(formatDistance(set.distanceM));
  if (trackingType !== 'DISTANCE' && set.elevationM) parts.push(`${frNumber(set.elevationM)} m D+`);
  // Mel, 2026-10-23 — « 8 × 12 kg · 1½ ».
  if (set.variant) parts.push(set.variant);
  return parts;
}

function formatBaseSet(set: SetLike, trackingType: ExerciseTrackingType): string {
  switch (trackingType) {
    case 'WEIGHT_REPS':
      return `${set.reps ?? '–'} × ${set.weightKg !== null ? loadWithUnit(set.weightKg) : '–'}`;
    case 'BODYWEIGHT_REPS': {
      const reps = `${set.reps ?? '–'} reps`;
      return set.weightKg ? `${reps} ${formatLoad(set.weightKg)}` : reps;
    }
    case 'DURATION': {
      const hold = set.durationSec !== null ? formatHold(set.durationSec) : '–';
      return set.weightKg ? `${hold} ${formatLoad(set.weightKg)}` : hold;
    }
    case 'DISTANCE': {
      // A 0 distance can't give a pace (division by zero -> "NaN /km").
      if (set.distanceM === null || set.distanceM <= 0) {
        return set.durationSec !== null ? formatClock(set.durationSec) : '–';
      }
      const km = set.distanceM / 1000;
      let line = formatDistance(set.distanceM);
      if (set.durationSec !== null) {
        line = `${L().sport.format.in(line, formatClock(set.durationSec))} · ${formatClock(set.durationSec / km)} /km`;
      }
      if (set.elevationM) {
        line += ` · ${frNumber(set.elevationM)} m D+`;
      }
      return line;
    }
    default:
      return '–';
  }
}

// ---- set input parsing (Story 12.5) ----------------------------------------

// Durations typed on a digits-only keypad (Android's number pad has no ':'):
// the last two digits are seconds — "45" → 45 s, "130" → 1:30, "2700" →
// 27:00, "10000" → 1:00:00. "m:ss" / "h:mm:ss" are accepted too. Returns null
// for empty input, NaN-free positive seconds otherwise, or undefined when
// unreadable (the caller shows "Valeur impossible.").
export function parseDurationInput(raw: string): number | null | undefined {
  const text = raw.trim();
  if (text === '') {
    return null;
  }
  if (/^\d+(:\d{1,2}){1,2}$/.test(text)) {
    const parts = text.split(':').map(Number);
    const [h, m, s] = parts.length === 3 ? parts : [0, parts[0]!, parts[1]!];
    if ((m ?? 0) >= 60 && parts.length === 3) {
      return undefined;
    }
    if ((s ?? 0) >= 60) {
      return undefined;
    }
    return (h ?? 0) * 3600 + (m ?? 0) * 60 + (s ?? 0);
  }
  if (!/^\d+$/.test(text)) {
    return undefined;
  }
  const digits = text.replace(/^0+(?=\d)/, '');
  const seconds = Number(digits.slice(-2));
  const rest = digits.length > 2 ? Number(digits.slice(0, -2)) : 0;
  if (digits.length > 2 && seconds >= 60) {
    return undefined;
  }
  // "rest" is minutes, or h+mm once it has more than two digits.
  const minutesPart = rest % 100;
  const hours = Math.floor(rest / 100);
  if (hours > 0 && minutesPart >= 60) {
    return undefined;
  }
  return hours * 3600 + minutesPart * 60 + seconds;
}

// 90 → "1:30", 3600 → "1:00:00" (what the duration field shows).
export function formatDurationInput(seconds: number | null): string {
  if (seconds === null) {
    return '';
  }
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

// "82,5" or "82.5" → 82.5 ("82," and ",5" too); '' → null; unreadable →
// undefined.
export function parseDecimal(raw: string): number | null | undefined {
  const text = raw.trim().replace(',', '.');
  if (text === '') {
    return null;
  }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) {
    return undefined;
  }
  return Number(text);
}

export function formatDecimalInput(value: number | null): string {
  // The language's decimal sign (« 82,5 » / « 82.5 »); parseDecimal reads both.
  return value === null ? '' : String(Math.round(value * 100) / 100).replace('.', formatNumber(0.5, 1).charAt(1));
}

// "préc. 8 × 80 kg" — the reference shown under a set.
export function previousLabel(set: SetLike | undefined, trackingType: ExerciseTrackingType): string | null {
  return set ? L().sport.format.previous(formatWorkoutSet(set, trackingType)) : null;
}

// Session effort (1–10) as a traffic light for the history (Mel's choice:
// one colour per session, not per set). Token names from the theme.
export function effortTone(effort: number | null): 'success' | 'warning' | 'danger' | null {
  if (effort === null) {
    return null;
  }
  return effort <= 4 ? 'success' : effort <= 7 ? 'warning' : 'danger';
}
