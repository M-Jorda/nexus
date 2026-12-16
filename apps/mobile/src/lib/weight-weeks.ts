import type { WeightLog } from '@nexus/types';
import { addDaysKey, mondayOfKey } from './week';
import { L } from '../i18n';
import { formatDate } from '../i18n/format';

// Mel, 2026-09-26: the weight chart shows one point per week — the average
// of that week's weigh-ins — over 4 weeks, 3 months, 6 months, 1 year or
// since the first weigh-in (and 1 week, Mel 2026-10-04: each weigh-in).

// Mel, 2026-11-30 — « garder les temporalités existantes, mais en rajouter une
// de quand on veut, de telle date à telle date »: 'custom', its two dates.
export type WeightRange = '1w' | '4w' | '3m' | '6m' | '1y' | 'all' | 'custom';
export interface CustomRange {
  from: string; // YYYY-MM-DD
  to: string;
}

// Read when drawn, in the language in use.
export const WEIGHT_RANGES = (): ReadonlyArray<{ value: WeightRange; label: string }> =>
  (['1w', '4w', '3m', '6m', '1y', 'all', 'custom'] as const).map((value) => ({ value, label: L().poids.ranges[value] }));

interface WeekAverage {
  monday: string; // YYYY-MM-DD
  // Where the point sits on the time axis: mid-week (Thursday).
  date: string;
  weightKg: number;
  count: number;
}

// Mel, 2026-10-04: one weigh-in counts per day, the last one entered (it
// corrects the one before). `logs` date-ascending, then by entry time.
export function dailyWeighIns(logs: WeightLog[]): WeightLog[] {
  const byDay = new Map<string, WeightLog>();
  for (const log of logs) byDay.set(log.date, log);
  return [...byDay.values()];
}

export function weeklyAverages(logs: WeightLog[]): WeekAverage[] {
  const weeks = new Map<string, { sum: number; count: number }>();
  for (const log of logs) {
    const monday = mondayOfKey(log.date);
    const week = weeks.get(monday) ?? { sum: 0, count: 0 };
    week.sum += log.weightKg;
    week.count += 1;
    weeks.set(monday, week);
  }
  return [...weeks.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monday, { sum, count }]) => ({
      monday,
      date: addDaysKey(monday, 3),
      weightKg: Math.round((sum / count) * 10) / 10,
      count,
    }));
}

function monthsBack(today: string, months: number): string {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1 - months, 1));
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(d, lastDay));
  return date.toISOString().slice(0, 10);
}

// First day shown for a range: the current week and the ones before it.
function rangeStart(range: Exclude<WeightRange, 'all' | 'custom'>, today: string): string {
  if (range === '1w') return addDaysKey(today, -6);
  return range === '4w'
    ? addDaysKey(mondayOfKey(today), -21)
    : mondayOfKey(monthsBack(today, range === '3m' ? 3 : range === '6m' ? 6 : 12));
}

export function weeksInRange(
  weeks: WeekAverage[],
  range: WeightRange,
  today: string,
  custom?: CustomRange,
): WeekAverage[] {
  if (range === 'all') return weeks;
  // The weeks the two dates touch.
  if (range === 'custom') {
    if (!custom) return weeks;
    return weeks.filter((week) => week.monday <= custom.to && addDaysKey(week.monday, 6) >= custom.from);
  }
  const start = rangeStart(range, today);
  return weeks.filter((week) => week.monday >= start);
}

// Mel, 2026-09-29: the trend view plots every weigh-in, not the weekly mean.
export function daysInRange(logs: WeightLog[], range: WeightRange, today: string, custom?: CustomRange): WeightLog[] {
  if (range === 'all') return logs;
  if (range === 'custom') {
    if (!custom) return logs;
    return logs.filter((log) => log.date >= custom.from && log.date <= custom.to);
  }
  const start = rangeStart(range, today);
  return logs.filter((log) => log.date >= start);
}

export interface WeightProgress {
  // Kilos gone toward the goal since the first weigh-in (negative: away from it).
  done: number;
  remaining: number;
  // 0..1, for the bar.
  fraction: number;
  losing: boolean;
}

// From the first weigh-in to the last, against the goal. `logs` date-ascending.
export function weightProgress(logs: WeightLog[], targetKg: number | null | undefined): WeightProgress | null {
  if (targetKg == null || logs.length === 0) return null;
  const start = logs[0]!.weightKg;
  const current = logs[logs.length - 1]!.weightKg;
  if (start === targetKg) return null;
  const losing = targetKg < start;
  const done = Math.round((losing ? start - current : current - start) * 10) / 10;
  const remaining = Math.max(0, Math.round((losing ? current - targetKg : targetKg - current) * 10) / 10);
  const fraction = Math.min(1, Math.max(0, done / Math.abs(start - targetKg)));
  return { done, remaining, fraction, losing };
}

// Mel, 2026-10-04 — "this week vs last week": the average of each week's
// weigh-ins (one per day). `logs` one per day.
export interface WeekComparison {
  thisWeek: number | null;
  lastWeek: number | null;
  // thisWeek − lastWeek, when both exist.
  delta: number | null;
}

export function weekComparison(logs: WeightLog[], today: string): WeekComparison {
  const monday = mondayOfKey(today);
  const lastMonday = addDaysKey(monday, -7);
  const mean = (from: string, to: string): number | null => {
    const values = logs.filter((log) => log.date >= from && log.date <= to).map((log) => log.weightKg);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  };
  const thisWeek = mean(monday, addDaysKey(monday, 6));
  const lastWeek = mean(lastMonday, addDaysKey(lastMonday, 6));
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    thisWeek: thisWeek === null ? null : round(thisWeek),
    lastWeek: lastWeek === null ? null : round(lastWeek),
    delta: thisWeek !== null && lastWeek !== null ? round(thisWeek - lastWeek) : null,
  };
}

// Mel, 2026-10-04 — "à ce rythme": the straight line through the last 4
// weeks' weigh-ins (one per day), so a day of water weighs little. Needs 4
// weigh-ins over at least 10 days.
export interface WeightPace {
  kgPerWeek: number;
  // The line's weight today.
  currentKg: number;
  // When the goal is reached at this pace; null when moving away from it or
  // flat; 'reached' once past it.
  reachDate: string | null | 'reached';
}

const PACE_DAYS = 28;
const FLAT_KG_PER_WEEK = 0.05;

export function weightPace(logs: WeightLog[], today: string, targetKg: number | null | undefined): WeightPace | null {
  const recent = logs.filter((log) => log.date > addDaysKey(today, -PACE_DAYS) && log.date <= today);
  if (recent.length < 4) return null;
  const day = (key: string) => Date.parse(`${key}T00:00:00Z`) / 86_400_000;
  const xs = recent.map((log) => day(log.date));
  if (Math.max(...xs) - Math.min(...xs) < 10) return null;
  const ys = recent.map((log) => log.weightKg);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const sxx = xs.reduce((sum, x) => sum + (x - mx) ** 2, 0);
  const slope = xs.reduce((sum, x, i) => sum + (x - mx) * (ys[i]! - my), 0) / sxx;
  const currentKg = my + slope * (day(today) - mx);
  const kgPerWeek = Math.round(slope * 7 * 100) / 100;
  let reachDate: WeightPace['reachDate'] = null;
  if (targetKg != null) {
    const gap = targetKg - currentKg;
    // Losing or gaining: from the first weigh-in toward the goal.
    const direction = Math.sign(targetKg - logs[0]!.weightKg);
    if (Math.abs(gap) < 0.05 || Math.sign(gap) !== direction) {
      reachDate = 'reached';
    } else if (Math.abs(kgPerWeek) >= FLAT_KG_PER_WEEK && Math.sign(gap) === Math.sign(slope)) {
      reachDate = addDaysKey(today, Math.round(gap / slope));
    }
  }
  return { kgPerWeek, currentKg: Math.round(currentKg * 10) / 10, reachDate };
}

// The weight axis' graduations: 3 to 5 round values covering [min, max].
export function niceTicks(rawMin: number, rawMax: number): { low: number; high: number; ticks: number[] } {
  // At least 1 kg, centred: a 100 g wobble isn't drawn as a cliff.
  const middle = (rawMin + rawMax) / 2;
  const min = Math.min(rawMin, middle - 0.5);
  const max = Math.max(rawMax, middle + 0.5);
  const span = max - min;
  const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20].find((candidate) => span / candidate <= 4) ?? 50;
  const low = Math.floor(min / step) * step;
  const high = Math.max(Math.ceil(max / step) * step, low + step);
  const ticks: number[] = [];
  for (let value = low; value <= high + step / 2; value += step) ticks.push(Math.round(value * 100) / 100);
  return { low, high, ticks };
}

// Mel, 2026-10-04 — the last waist taken, and its change over 4 weeks (the
// first one taken in that window). `logs` date-ascending.
export function waistSummary(logs: WeightLog[], today: string): { lastCm: number; deltaCm: number | null } | null {
  const taken = logs.filter((log) => log.waistCm != null);
  const last = taken[taken.length - 1];
  if (!last) return null;
  const since = taken.find((log) => log.date >= addDaysKey(today, -28));
  const deltaCm = since && since !== last ? Math.round((last.waistCm! - since.waistCm!) * 10) / 10 : null;
  return { lastCm: last.waistCm!, deltaCm };
}

// "29 sept."
export function shortWeekLabel(monday: string): string {
  return formatDate(`${monday}T00:00:00Z`, {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  });
}

// Mel, 2026-10-11 — « tous les jours depuis 3 semaines… sur le graph il y a
// comme un gribouillis »: the trend of a day, the mean of the weigh-ins of
// its last `days` days (itself included), from every weigh-in — the first
// days of a period lean on the ones just before it. Keyed by date.
export function trailingAverages(logs: Array<{ date: string; weightKg: number }>, days = 7): Map<string, number> {
  const sorted = [...logs].sort((a, b) => a.date.localeCompare(b.date));
  const out = new Map<string, number>();
  for (const log of sorted) {
    const from = addDaysKey(log.date, -(days - 1));
    const window = sorted.filter((other) => other.date >= from && other.date <= log.date);
    out.set(log.date, window.reduce((sum, other) => sum + other.weightKg, 0) / window.length);
  }
  return out;
}
