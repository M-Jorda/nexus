import type { EnergyDay } from '@nexus/types';
import { addDaysKey } from './week';
import { L } from '../i18n';

// Mel, 2026-10-04 — the day's felt energy (1–5), forecast in the morning from
// what usually weighs on it, rated by Mel in the evening. Starts from general
// rules; from LEARN_AFTER evenings rated, learns Mel's own weights (a ridge
// regression pulled toward the rules, so a few evenings can't swing it).

export interface ForecastReason {
  text: string;
  // Points on the 1–5 scale (negative: lowers it).
  effect: number;
}

export interface EnergyForecast {
  score: number;
  reasons: ForecastReason[];
  // Evenings it learned from (0 while on the general rules).
  learnedFrom: number;
}

const FEATURES = ['sleep', 'restingHr', 'deficitStreak', 'yesterdayDeficit', 'yesterdayLoad'] as const;
type Feature = (typeof FEATURES)[number];
type Features = Record<Feature, number>;

// The general rules: from a 3.6 day, what each unit of strain costs.
const PRIOR_BASE = 3.6;
const PRIOR: Features = {
  // Per hour of sleep under 7 h 30.
  sleep: -0.5,
  // Per beat above the usual resting heart rate.
  restingHr: -0.1,
  // Per day in a row of a real deficit.
  deficitStreak: -0.05,
  // Per 500 kcal of yesterday's deficit.
  yesterdayDeficit: -0.25,
  // Per 300 kcal of yesterday's activity above 500.
  yesterdayLoad: -0.2,
};
const GOOD_SLEEP_MIN = 450;
const DEFICIT_DAY_KCAL = 300;
export const LEARN_AFTER = 21;
const RIDGE = 5;

export function featuresFor(date: string, days: readonly EnergyDay[]): Features | null {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const today = byDate.get(date);
  if (!today) return null;
  const yesterday = byDate.get(addDaysKey(date, -1));
  const resting = days
    .filter((day) => day.date < date && day.date >= addDaysKey(date, -30) && day.restingHeartRate !== null)
    .map((day) => day.restingHeartRate!)
    .sort((a, b) => a - b);
  const usual = resting.length >= 5 ? resting[Math.floor(resting.length / 2)]! : null;
  let streak = 0;
  for (let key = addDaysKey(date, -1); streak < 14; key = addDaysKey(key, -1)) {
    const day = byDate.get(key);
    if (!day || day.intakeKcal === null || day.incomplete || day.intakeKcal - day.tdeeKcal > -DEFICIT_DAY_KCAL) break;
    streak += 1;
  }
  const yesterdayBalance =
    yesterday && yesterday.intakeKcal !== null && !yesterday.incomplete ? yesterday.intakeKcal - yesterday.tdeeKcal : 0;
  return {
    sleep: today.sleepMinutes !== null ? Math.max(0, GOOD_SLEEP_MIN - today.sleepMinutes) / 60 : 0,
    restingHr: usual !== null && today.restingHeartRate !== null ? Math.max(0, today.restingHeartRate - usual) : 0,
    deficitStreak: streak,
    yesterdayDeficit: Math.max(0, -yesterdayBalance) / 500,
    yesterdayLoad: yesterday ? Math.max(0, yesterday.activityKcal - 500) / 300 : 0,
  };
}

// Solves (A) x = b by Gaussian elimination (a small dense system).
function solve(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) if (Math.abs(m[row]![col]!) > Math.abs(m[pivot]![col]!)) pivot = row;
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    const p = m[col]![col]!;
    if (Math.abs(p) < 1e-9) continue;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = m[row]![col]! / p;
      for (let k = col; k <= n; k += 1) m[row]![k]! -= factor * m[col]![k]!;
    }
  }
  return m.map((row, i) => (Math.abs(row[i]!) < 1e-9 ? 0 : row[n]! / row[i]!));
}

// Mel's own weights from the rated evenings: minimises the squared error
// plus RIDGE × the distance to the general rules.
export function learnWeights(samples: ReadonlyArray<{ features: Features; rating: number }>): {
  base: number;
  weights: Features;
} {
  const prior = [PRIOR_BASE, ...FEATURES.map((feature) => PRIOR[feature])];
  if (samples.length < LEARN_AFTER) return { base: PRIOR_BASE, weights: { ...PRIOR } };
  const size = prior.length;
  const a = Array.from({ length: size }, (_, i) => Array.from({ length: size }, (_, j) => (i === j ? RIDGE : 0)));
  const b = prior.map((value) => RIDGE * value);
  for (const sample of samples) {
    const x = [1, ...FEATURES.map((feature) => sample.features[feature])];
    for (let i = 0; i < size; i += 1) {
      b[i]! += x[i]! * sample.rating;
      for (let j = 0; j < size; j += 1) a[i]![j]! += x[i]! * x[j]!;
    }
  }
  const w = solve(a, b);
  return {
    base: w[0]!,
    weights: Object.fromEntries(FEATURES.map((feature, i) => [feature, w[i + 1]!])) as Features,
  };
}

const hours = (minutes: number) =>
  L().common.hoursMinutes(Math.floor(minutes / 60), String(Math.round(minutes % 60)).padStart(2, '0'));

export function forecastEnergy(
  date: string,
  days: readonly EnergyDay[],
  ratings: ReadonlyArray<{ date: string; rating: number }>,
): EnergyForecast | null {
  const features = featuresFor(date, days);
  if (!features) return null;
  const samples = ratings
    .filter((rating) => rating.date < date)
    .map((rating) => ({ features: featuresFor(rating.date, days), rating: rating.rating }))
    .filter((sample): sample is { features: Features; rating: number } => sample.features !== null);
  const { base, weights } = learnWeights(samples);
  const today = days.find((day) => day.date === date)!;
  const effect = (feature: Feature) => weights[feature] * features[feature];
  const reasons: ForecastReason[] = [];
  if (today.sleepMinutes !== null) {
    reasons.push({
      text:
        features.sleep > 0
          ? L().energie.forecast.shortNight(hours(today.sleepMinutes))
          : L().energie.forecast.goodNight(hours(today.sleepMinutes)),
      effect: features.sleep > 0 ? effect('sleep') : 0,
    });
  }
  if (features.restingHr > 0) {
    reasons.push({
      text: L().energie.forecast.restingHr(Math.round(features.restingHr)),
      effect: effect('restingHr'),
    });
  }
  if (features.deficitStreak >= 2) {
    reasons.push({ text: L().energie.forecast.deficitStreak(features.deficitStreak), effect: effect('deficitStreak') });
  }
  if (features.yesterdayDeficit > 0.4) {
    reasons.push({
      text: L().energie.forecast.yesterdayDeficit(Math.round(features.yesterdayDeficit * 500)),
      effect: effect('yesterdayDeficit'),
    });
  }
  if (features.yesterdayLoad > 0.5) {
    reasons.push({ text: L().energie.forecast.yesterdayLoad, effect: effect('yesterdayLoad') });
  }
  const raw = base + FEATURES.reduce((sum, feature) => sum + effect(feature), 0);
  return {
    score: Math.min(5, Math.max(1, Math.round(raw * 2) / 2)),
    reasons: reasons.sort((a, b) => a.effect - b.effect),
    learnedFrom: samples.length >= LEARN_AFTER ? samples.length : 0,
  };
}
