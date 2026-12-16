import type { EnergyDay, EnergyEstimateResponse } from '@nexus/types';

// The energy estimate's days (feature « energie »; was lib/accueil.ts).

function parseKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year!, month! - 1, day);
}

function toKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

// Days up to today, oldest first. The API never returns future days;
// `projected` only means "weight extrapolated since the last weigh-in"
// (today included) — those days are real and must be kept.
export function pastDays(days: EnergyDay[], todayKey: string): EnergyDay[] {
  return days.filter((day) => day.date <= todayKey).sort((a, b) => a.date.localeCompare(b.date));
}

interface WeightDelta {
  value: number; // kg, today − 7 days ago
  towardGoal: boolean;
}

// Change of the estimated weight over the last 7 days; "toward the goal"
// when it reduces the distance to targetWeightKg (DL-V2-27). No goal or no
// movement → neutral.
export function weightDelta(days: EnergyDay[], todayKey: string, targetKg: number | null): WeightDelta | null {
  const past = pastDays(days, todayKey);
  if (past.length < 2) return null;
  const last = past[past.length - 1]!;
  const weekAgo = parseKey(last.date);
  weekAgo.setDate(weekAgo.getDate() - 7); // calendar days: DST-safe
  const weekAgoKey = toKey(weekAgo);
  const base = past.find((day) => day.date >= weekAgoKey) ?? past[0]!;
  if (base === last) return null;
  const value = last.estimatedWeightKg - base.estimatedWeightKg;
  const towardGoal =
    targetKg !== null && Math.abs(value) >= 0.05
      ? Math.abs(last.estimatedWeightKg - targetKg) < Math.abs(base.estimatedWeightKg - targetKg)
      : false;
  return { value, towardGoal };
}

// Today's day of the energy estimate (the estimate ends today). Shared by the
// Accueil Calories tile and Santé → Nutrition so both always agree.
export function todayEnergyDay(estimate: EnergyEstimateResponse | undefined, todayKey: string): EnergyDay | null {
  return estimate?.days.find((day) => day.date === todayKey) ?? null;
}
