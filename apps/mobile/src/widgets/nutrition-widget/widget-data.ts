import { DEFAULT_STEPS_GOAL, type NutritionTargets } from '@nexus/types';
import { todayDateKey } from '../../lib/format';
import {
  calorieBudget,
  exerciseAdjustedTargets,
  gauge,
  type CalorieLevel,
  type MacroGauge,
} from '../../lib/nutrition-summary';
import { restingKcal } from '../../lib/weight-goals';
import { listMealsOn } from '../../offline/meals-repo';
import { readProfile } from '../../offline/profile-store';
import { activityBetween, localEnergyEstimate } from '../../offline/energy-repo';

export interface NutritionWidgetData {
  eaten: number;
  // The calorie goal and the day's activity, for "Objectif − Aliments +
  // Exercice"; null without goals.
  goal: number | null;
  exercise: number;
  // Goal + the day's activity (as the Accueil tile); null without goals.
  budget: number | null;
  // Past the budget: orange while still under maintenance, red beyond it
  // (Mel, 2026-10-04).
  level: CalorieLevel;
  macros: { protein: MacroGauge; carbs: MacroGauge; fat: MacroGauge } | null;
  // Resting expenditure so far today plus the day's activity; null without
  // an energy estimate (profile or weigh-in missing).
  burned: number | null;
  steps: number | null;
  stepsGoal: number;
}

// Mel, 2026-09-30 — the day's calories at a glance: the same numbers as
// Accueil → Calories (goal − food + exercise, macro goals raised by the
// exercise), all read on the phone (the widget renders headless).
export async function nutritionWidgetData(now = new Date()): Promise<NutritionWidgetData> {
  const today = todayDateKey();
  const [meals, profile, estimate, activity] = await Promise.all([
    listMealsOn(today).catch(() => []),
    readProfile(),
    localEnergyEstimate(today).catch(() => null),
    activityBetween(today, today).catch(() => []),
  ]);
  const totals = meals.reduce(
    (sum, meal) => ({
      calories: sum.calories + meal.calories,
      protein: sum.protein + meal.protein,
      carbs: sum.carbs + meal.carbs,
      fat: sum.fat + meal.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
  const day = estimate?.days.find((row) => row.date === today) ?? null;
  const exercise = day?.activityKcal ?? 0;
  const targets: NutritionTargets | null = profile?.nutritionTargets ?? null;
  const adjusted = targets ? exerciseAdjustedTargets(targets, exercise) : null;
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const elapsed = Math.min(1, (now.getTime() - midnight.getTime()) / 86_400_000);
  const resting = day ? day.bmrKcal * (estimate?.calibration?.factor ?? 1) : null;
  const budget = targets
    ? calorieBudget(
        targets.calories,
        totals.calories,
        exercise,
        restingKcal(profile?.personalInfo, day?.bmrKcal, estimate?.calibration?.factor),
      )
    : null;
  return {
    eaten: Math.round(totals.calories),
    goal: targets?.calories ?? null,
    exercise: Math.round(Math.max(0, exercise)),
    budget: budget?.budget ?? null,
    level: budget?.level ?? 'ok',
    macros: adjusted
      ? {
          protein: gauge(Math.round(totals.protein), adjusted.protein),
          carbs: gauge(Math.round(totals.carbs), adjusted.carbs),
          fat: gauge(Math.round(totals.fat), adjusted.fat),
        }
      : null,
    burned: resting !== null && day ? Math.round(resting * elapsed + day.activityKcal) : null,
    steps: activity[0]?.steps ?? day?.steps ?? null,
    stepsGoal: profile?.personalInfo?.stepsGoal ?? DEFAULT_STEPS_GOAL,
  };
}
