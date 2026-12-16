import { listMealsOn } from '../offline/meals-repo';

// Mel, 2026-11-04 — Repas's facts of the day, for the evening's examen.
// For the AI: in French.
export async function mealsDayFacts(today: string): Promise<string[]> {
  const meals = await listMealsOn(today).catch(() => []);
  if (meals.length === 0) return [];
  const kcal = meals.reduce((sum, meal) => sum + (meal.calories ?? 0), 0);
  return [`${meals.length} aliments notés, ${Math.round(kcal)} kcal`];
}
