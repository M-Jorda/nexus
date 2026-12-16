import type { NutritionTargets } from '@nexus/types';
import { L } from '../i18n';
import { formatNumber } from '../i18n/format';

// Pure numbers behind the Nutrition summary (MyFitnessPal-style): the
// calorie budget is the goal plus today's activity, minus what was eaten.

export interface MacroGauge {
  eaten: number;
  goal: number;
  remaining: number; // negative when over
  ratio: number; // eaten / goal, capped at 1 for drawing
  over: boolean;
}

export function gauge(eaten: number, goal: number): MacroGauge {
  const remaining = goal - eaten;
  return {
    eaten,
    goal,
    remaining,
    ratio: goal > 0 ? Math.min(1, Math.max(0, eaten / goal)) : 0,
    over: goal > 0 && eaten > goal,
  };
}

// Mel, 2026-10-04: past the goal is orange while still under maintenance
// (the resting metabolism + the day's activity: part of the deficit eaten,
// no gain), red beyond it (a surplus).
export type CalorieLevel = 'ok' | 'deficit-eaten' | 'surplus';

interface CalorieBudget extends MacroGauge {
  exercise: number;
  budget: number;
  // Resting metabolism + activity; null when the metabolism isn't known.
  maintenance: number | null;
  level: CalorieLevel;
}

// Goal − food + exercise = remaining.
export function calorieBudget(
  goal: number,
  eaten: number,
  exercise: number,
  restingKcal: number | null = null,
): CalorieBudget {
  const activity = Math.max(0, exercise);
  const budget = goal + activity;
  const maintenance = restingKcal !== null && restingKcal > goal ? restingKcal + activity : null;
  const level: CalorieLevel =
    budget <= 0 || eaten <= budget ? 'ok' : maintenance !== null && eaten <= maintenance ? 'deficit-eaten' : 'surplus';
  return { ...gauge(eaten, budget), goal, exercise: activity, budget, maintenance, level };
}

// A starting point from a calorie goal (the resting expenditure — see
// NutritionTargetsSheet) and the weight: protein 1.8 g/kg; fat 25% of kcal;
// carbs the rest. Mel, 2026-11-03: with the scale's lean mass, protein is
// 2.2 g per kg of it instead (`proteinGrams`, health/body-rules.ts).
// Mel, 2026-11-04 (NEXUS Alpha, guard rails) — no calorie goal under this:
// below it, a diet needs medical follow-up. Suggestions stop there and a
// goal typed under it is refused.
export const CALORIE_FLOOR = 1200;

export function suggestTargets(goalKcal: number, weightKg: number, proteinGrams?: number | null): NutritionTargets {
  const calories = Math.max(CALORIE_FLOOR, Math.round(goalKcal / 10) * 10);
  const protein = proteinGrams ?? Math.round(1.8 * weightKg);
  const fat = Math.round((0.25 * calories) / 9);
  const carbs = Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4));
  return { calories, protein, carbs, fat };
}

// Exercise raises the whole day's budget: the macro goals grow in the same
// proportion as the calories (goal + exercise) / goal.
export function exerciseAdjustedTargets(
  targets: NutritionTargets,
  exerciseKcal: number,
): NutritionTargets & { factor: number } {
  const factor = targets.calories > 0 ? (targets.calories + Math.max(0, exerciseKcal)) / targets.calories : 1;
  return {
    calories: targets.calories + Math.max(0, exerciseKcal),
    protein: Math.round(targets.protein * factor),
    carbs: Math.round(targets.carbs * factor),
    fat: Math.round(targets.fat * factor),
    factor,
  };
}

interface TargetsCheck {
  macroKcal: number; // 4 × protein + 4 × carbs + 9 × fat
  diffPercent: number; // vs the calorie goal
  consistent: boolean; // within ±5 %
  warnings: string[];
}

// Are the macro goals realistic for the calorie goal? Atwater factors (4/4/9
// kcal per g); protein 1.2–2.5 g/kg when the weight is known; fat ≥ 20 % of
// the calories (below that, hormonal health suffers).
// `restingKcal`: the resting metabolism (typed or estimated), to warn under it.
export function checkTargets(
  targets: NutritionTargets,
  weightKg: number | null,
  restingKcal: number | null = null,
): TargetsCheck {
  const macroKcal = Math.round(4 * targets.protein + 4 * targets.carbs + 9 * targets.fat);
  const diffPercent = targets.calories > 0 ? Math.round(((macroKcal - targets.calories) / targets.calories) * 100) : 0;
  const warnings: string[] = [];
  if (weightKg && weightKg > 0) {
    const perKg = targets.protein / weightKg;
    if (perKg < 1.2) {
      warnings.push(L().repas.proteinLow(formatNumber(perKg, 1)));
    } else if (perKg > 2.5) {
      warnings.push(L().repas.proteinHigh(formatNumber(perKg, 1)));
    }
  }
  if (targets.calories > 0 && targets.calories < CALORIE_FLOOR) {
    warnings.push(L().repas.targets.floor);
  } else if (restingKcal && targets.calories < restingKcal) {
    warnings.push(L().repas.targets.belowResting(formatNumber(Math.round(restingKcal))));
  }
  if (targets.calories > 0 && (9 * targets.fat) / targets.calories < 0.2) {
    warnings.push(L().repas.fatLow);
  }
  return { macroKcal, diffPercent, consistent: Math.abs(diffPercent) <= 5, warnings };
}

// Carbs that make the macros add up to the calorie goal (never negative).
export function balancingCarbs(targets: NutritionTargets): number {
  return Math.max(0, Math.round((targets.calories - 4 * targets.protein - 9 * targets.fat) / 4));
}
