import { measuredBmrKcal } from '../health/body-composition';
import type { PersonalInfo, WeightGoal } from '@nexus/types';

// Mel, 2026-10-04 — dated weight milestones (one weight, then
// a lower one…): for each, the pace it asks for, whether that's realistic, and the
// daily deficit it means (~7,700 kcal per kilo).

export const KCAL_PER_KG = 7700;

// The milestones, oldest date first; a profile from before them has a single
// goal (targetWeightKg / targetWeightDate).
export function effectiveGoals(info: PersonalInfo | null | undefined): WeightGoal[] {
  if (info?.weightGoals && info.weightGoals.length > 0) {
    return [...info.weightGoals].sort((a, b) => a.date.localeCompare(b.date));
  }
  if (info?.targetWeightKg != null) {
    return [{ weightKg: info.targetWeightKg, date: info.targetWeightDate ?? '' }];
  }
  return [];
}

// Mel, 2026-10-10 — « selon le nombre d'étapes, certaines mineures et
// d'autres majeures »: about one in three is major, spread evenly, the last
// one always — unless Mel chose (goal.major).
export function defaultMajor(index: number, count: number): boolean {
  const majors = Math.max(1, Math.round(count / 3));
  for (let k = 1; k <= majors; k += 1) if (Math.round((count * k) / majors) - 1 === index) return true;
  return false;
}

export function isMajor(goals: WeightGoal[], index: number): boolean {
  return goals[index]?.major ?? defaultMajor(index, goals.length);
}

// Losing or gaining toward `goalKg` from `fromKg`.
const reached = (fromKg: number, goalKg: number, currentKg: number) =>
  goalKg < fromKg ? currentKg <= goalKg : goalKg > fromKg ? currentKg >= goalKg : true;

export type GoalStatus = 'reached' | 'past' | 'realistic' | 'ambitious' | 'too-fast' | 'no-date';

export interface GoalPlan extends WeightGoal {
  status: GoalStatus;
  // From the previous milestone (or today's weight for the first one ahead).
  fromKg: number;
  days: number;
  // Signed: negative to lose.
  kgPerWeek: number;
  kgPerMonth: number;
  // Positive: a deficit; negative: a surplus.
  deficitKcal: number;
  // The current milestone: the first one neither reached nor past.
  current: boolean;
}

// Above 1 % of the weight a week is too fast (muscle goes with it); up to
// 0.5 % is comfortable.
const COMFORTABLE = 0.005;
const MAX = 0.01;

export function goalPlans(
  goals: WeightGoal[],
  currentKg: number | null,
  firstKg: number | null,
  today: string,
): GoalPlan[] {
  if (currentKg === null) return [];
  let fromKg = currentKg;
  let fromDate = today;
  let currentFound = false;
  return goals.map((goal) => {
    const days = goal.date ? Math.round((Date.parse(goal.date) - Date.parse(fromDate)) / 86_400_000) : 0;
    const change = goal.weightKg - fromKg;
    const kgPerWeek = days > 0 ? (change / days) * 7 : 0;
    const share = Math.abs(kgPerWeek) / fromKg;
    let status: GoalStatus;
    if (reached(firstKg ?? currentKg, goal.weightKg, currentKg)) status = 'reached';
    else if (!goal.date) status = 'no-date';
    else if (goal.date < today) status = 'past';
    else status = share <= COMFORTABLE ? 'realistic' : share <= MAX ? 'ambitious' : 'too-fast';
    const current = !currentFound && status !== 'reached' && status !== 'past';
    if (current) currentFound = true;
    const plan: GoalPlan = {
      ...goal,
      status,
      fromKg: round1(fromKg),
      days,
      kgPerWeek: round2(kgPerWeek),
      kgPerMonth: round2(kgPerWeek * (30.44 / 7)),
      deficitKcal: days > 0 ? Math.round(((fromKg - goal.weightKg) * KCAL_PER_KG) / days / 10) * 10 : 0,
      current,
    };
    // The next milestone starts where this one ends.
    if (status !== 'reached' && status !== 'past') {
      fromKg = goal.weightKg;
      if (goal.date > fromDate) fromDate = goal.date;
    }
    return plan;
  });
}

export function currentGoal(plans: GoalPlan[]): GoalPlan | null {
  return plans.find((plan) => plan.current) ?? null;
}

// The resting metabolism the targets use: the scale's measure of the last
// two weeks (Mel, 2026-11-03 — Renpho), else Mel's own figure, else NEXUS's
// estimate (the formula, recalibrated on the weigh-ins once learned).
export function restingKcal(
  info: PersonalInfo | null | undefined,
  estimatedBmrKcal: number | null | undefined,
  calibrationFactor: number | null | undefined,
): number | null {
  const measured = measuredBmrKcal();
  if (measured !== null) return measured;
  if (info?.bmrKcal != null) return info.bmrKcal;
  return estimatedBmrKcal != null ? Math.round(estimatedBmrKcal * (calibrationFactor ?? 1)) : null;
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const round2 = (value: number) => Math.round(value * 100) / 100;
