import { L } from '../i18n';
import { formatNumber } from '../i18n/format';
// Mel, 2026-11-03 — the Renpho scale's measures (« weight, BMI, body fat %,
// subcutaneous fat, visceral fat, muscle mass, skeletal muscle %, bone
// mass, fat-free mass, metabolic age, BMR, body water %, protein % ») and
// what NEXUS makes of them. Pure: the store is body-composition.ts.
// Bioimpedance moves with the body's water from one day to the next, so
// everything is read on 7-day averages, never on one weigh-in.

export const BODY_FIELDS = [
  'weightKg',
  'bmi',
  'fatPct',
  'fatFreeKg',
  'subcutaneousFatPct',
  'visceralFat',
  'waterPct',
  'skeletalMusclePct',
  'muscleKg',
  'boneKg',
  'proteinPct',
  'bmrKcal',
  'metabolicAge',
] as const;

export type BodyField = (typeof BODY_FIELDS)[number];

export type BodyValues = Partial<Record<BodyField, number>>;

// One day: each field's last measure that day (Mel: the day's last weigh-in).
export interface BodyDay {
  date: string;
  values: BodyValues;
  // When each field was measured (ISO), to keep the latest.
  at: Partial<Record<BodyField, string>>;
}

// The label (and the « years » unit) read in the language in use when asked.
function field(name: BodyField, unit: string | (() => string), digits: number) {
  return {
    get label(): string {
      return L().poids.body.fields[name];
    },
    get unit(): string {
      return typeof unit === 'string' ? unit : unit();
    },
    digits,
  };
}

export const BODY_LABELS: Record<BodyField, { readonly label: string; readonly unit: string; digits: number }> = {
  weightKg: field('weightKg', 'kg', 1),
  bmi: field('bmi', '', 1),
  fatPct: field('fatPct', '%', 1),
  fatFreeKg: field('fatFreeKg', 'kg', 1),
  subcutaneousFatPct: field('subcutaneousFatPct', '%', 1),
  visceralFat: field('visceralFat', '', 0),
  waterPct: field('waterPct', '%', 1),
  skeletalMusclePct: field('skeletalMusclePct', '%', 1),
  muscleKg: field('muscleKg', 'kg', 1),
  boneKg: field('boneKg', 'kg', 1),
  proteinPct: field('proteinPct', '%', 1),
  bmrKcal: field('bmrKcal', 'kcal', 0),
  metabolicAge: field('metabolicAge', () => L().poids.body.years, 0),
};

// What a value may be (outside: a misread column, dropped).
const RANGES: Record<BodyField, [number, number]> = {
  weightKg: [20, 400],
  bmi: [8, 80],
  fatPct: [2, 75],
  fatFreeKg: [15, 200],
  subcutaneousFatPct: [1, 70],
  visceralFat: [1, 60],
  waterPct: [20, 80],
  skeletalMusclePct: [10, 80],
  muscleKg: [10, 200],
  boneKg: [0.5, 10],
  proteinPct: [3, 40],
  bmrKcal: [700, 5000],
  metabolicAge: [10, 100],
};

export function plausible(field: BodyField, value: number | null | undefined): value is number {
  if (value === null || value === undefined || !Number.isFinite(value)) return false;
  const [low, high] = RANGES[field];
  return value >= low && value <= high;
}

// Adds one measure to the days, keeping per field the latest of its day.
export function mergeMeasure(days: Record<string, BodyDay>, date: string, at: string, values: BodyValues): void {
  const day = (days[date] ??= { date, values: {}, at: {} });
  for (const field of BODY_FIELDS) {
    const value = values[field];
    if (!plausible(field, value)) continue;
    const previous = day.at[field];
    if (previous === undefined || previous <= at) {
      day.values[field] = value;
      day.at[field] = at;
    }
  }
}

const pad = (value: number) => String(value).padStart(2, '0');

// ── Reading the days ────────────────────────────────────────────────────

export function addDays(key: string, days: number): string {
  const date = new Date(`${key}T12:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Fat in kg, muscle in kg (the scale's muscle mass, else its fat-free mass).
function derived(values: BodyValues): BodyValues & { fatKg?: number; leanKg?: number } {
  const fatKg =
    values.weightKg !== undefined && values.fatPct !== undefined ? (values.weightKg * values.fatPct) / 100 : undefined;
  return { ...values, fatKg, leanKg: values.muscleKg ?? values.fatFreeKg };
}

type Averaged = BodyValues & { fatKg?: number; leanKg?: number; count: number };

// The average of each field over [from, to] (date keys, included).
export function averageOver(days: BodyDay[], from: string, to: string): Averaged {
  const inRange = days.filter((day) => day.date >= from && day.date <= to).map((day) => derived(day.values));
  const result: Averaged = { count: inRange.length };
  const keys = [...BODY_FIELDS, 'fatKg', 'leanKg'] as const;
  for (const key of keys) {
    const values = inRange.map((day) => day[key]).filter((value): value is number => value !== undefined);
    if (values.length > 0) result[key] = values.reduce((sum, value) => sum + value, 0) / values.length;
  }
  return result;
}

export interface BodyInsights {
  latest: BodyDay | null;
  // Last 7 days and the 7 days three weeks before.
  now: Averaged;
  before: Averaged;
  // muscleLoss: the « losing muscle too » verdict (a notification is sent).
  verdict: { tone: 'good' | 'watch' | 'neutral'; text: string; muscleLoss?: true } | null;
  water: string | null;
  proteinGrams: number | null;
  measuredBmr: number | null;
  training: string | null;
  monthly: string | null;
}

const fr = (value: number, digits = 1) => formatNumber(value, digits);
const signed = (value: number, digits = 1) =>
  `${value > 0 ? '+' : value < 0 ? '−' : '±'}${fr(Math.abs(value), digits)}`;

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

export function bodyInsights(
  input: BodyDay[],
  today: string,
  // Checked sets per day (date → count), for « muscle et programme ».
  setsByDay: Record<string, number> = {},
): BodyInsights {
  const days = [...input].sort((a, b) => a.date.localeCompare(b.date));
  const latest = days.filter((day) => day.date <= today).at(-1) ?? null;
  const now = averageOver(days, addDays(today, -6), today);
  const before = averageOver(days, addDays(today, -27), addDays(today, -21));

  // Graisse et muscle: what three weeks changed.
  let verdict: BodyInsights['verdict'] = null;
  if (now.count >= 2 && before.count >= 2 && now.fatKg !== undefined && before.fatKg !== undefined) {
    const fat = now.fatKg - before.fatKg;
    const lean = now.leanKg !== undefined && before.leanKg !== undefined ? now.leanKg - before.leanKg : null;
    const weight = (now.weightKg ?? 0) - (before.weightKg ?? 0);
    const parts = L().poids.body.parts(signed(fat), lean !== null ? signed(lean) : null);
    if (lean !== null && lean <= -0.5 && weight < 0) {
      verdict = {
        tone: 'watch',
        text: L().poids.body.losingMuscle(parts),
        muscleLoss: true,
      };
    } else if (fat < -0.2 && (lean === null || lean > -0.5)) {
      verdict = { tone: 'good', text: L().poids.body.losingFat(parts) };
    } else if (fat > 0.3 && lean !== null && lean > 0.2) {
      verdict = { tone: 'neutral', text: L().poids.body.gainingMuscle(parts) };
    } else if (fat > 0.3) {
      verdict = { tone: 'watch', text: L().poids.body.fatUp(parts) };
    } else {
      verdict = { tone: 'neutral', text: L().poids.body.stable(parts) };
    }
  }

  // Eau: a jump on the scale that is mostly water.
  let water: string | null = null;
  if (latest?.date === today && latest.values.weightKg !== undefined && latest.values.waterPct !== undefined) {
    const week = averageOver(days, addDays(today, -7), addDays(today, -1));
    if (week.count >= 3 && week.weightKg !== undefined && week.waterPct !== undefined) {
      const kg = latest.values.weightKg - week.weightKg;
      const pts = latest.values.waterPct - week.waterPct;
      if (kg >= 0.5 && pts >= 0.8) {
        water = L().poids.body.waterUp(signed(kg), signed(pts), Math.abs(pts) >= 2);
      } else if (kg <= -0.5 && pts <= -0.8) {
        water = L().poids.body.waterDown(signed(kg), signed(pts), Math.abs(pts) >= 2);
      }
    }
  }

  // Protéines: 2,2 g par kg de masse maigre.
  const fatFree =
    now.fatFreeKg ??
    (now.weightKg !== undefined && now.fatPct !== undefined ? now.weightKg * (1 - now.fatPct / 100) : undefined);
  const proteinGrams = fatFree !== undefined ? Math.round((2.2 * fatFree) / 5) * 5 : null;

  // Métabolisme: the scale's, over two weeks.
  const bmrs = days
    .filter((day) => day.date > addDays(today, -14) && day.date <= today)
    .map((day) => day.values.bmrKcal)
    .filter((value): value is number => value !== undefined);
  const measuredBmr = bmrs.length > 0 ? Math.round(median(bmrs)) : null;

  // Muscle et programme: the sets of these 4 weeks against the 4 before.
  const setsBetween = (from: string, to: string) =>
    Object.entries(setsByDay)
      .filter(([date]) => date >= from && date <= to)
      .reduce((sum, [, count]) => sum + count, 0) / 4;
  let training: string | null = null;
  const recentSets = setsBetween(addDays(today, -27), today);
  const leanNow = averageOver(days, addDays(today, -6), today).leanKg;
  const leanThen = averageOver(days, addDays(today, -34), addDays(today, -28)).leanKg;
  if (recentSets > 0 && leanNow !== undefined && leanThen !== undefined) {
    const earlierSets = setsBetween(addDays(today, -55), addDays(today, -28));
    training = L().poids.body.training(
      signed(leanNow - leanThen),
      fr(recentSets, 0),
      earlierSets > 0 ? fr(earlierSets, 0) : null,
    );
  }

  // Bilan du mois: visceral fat and metabolic age, this month and the last.
  let monthly: string | null = null;
  const month = today.slice(0, 7);
  const lastMonthDate = new Date(`${month}-01T12:00:00`);
  lastMonthDate.setMonth(lastMonthDate.getMonth() - 1);
  const lastMonth = `${lastMonthDate.getFullYear()}-${pad(lastMonthDate.getMonth() + 1)}`;
  const thisM = averageOver(days, `${month}-01`, `${month}-31`);
  const lastM = averageOver(days, `${lastMonth}-01`, `${lastMonth}-31`);
  const monthParts: string[] = [];
  if (thisM.visceralFat !== undefined) {
    monthParts.push(
      L().poids.body.visceral(
        fr(thisM.visceralFat, 0),
        lastM.visceralFat !== undefined ? fr(lastM.visceralFat, 0) : null,
      ),
    );
  }
  if (thisM.metabolicAge !== undefined) {
    monthParts.push(
      L().poids.body.metabolicAge(
        fr(thisM.metabolicAge, 0),
        lastM.metabolicAge !== undefined ? fr(lastM.metabolicAge, 0) : null,
      ),
    );
  }
  if (monthParts.length > 0) monthly = L().poids.body.month(monthParts.join(', '));

  return { latest, now, before, verdict, water, proteinGrams, measuredBmr, training, monthly };
}

export function formatBodyValue(field: BodyField, value: number): string {
  const { unit, digits } = BODY_LABELS[field];
  return `${fr(value, digits)}${unit ? ` ${unit}` : ''}`;
}
