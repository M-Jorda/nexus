import { MealType } from '@nexus/types';
import { L } from '../i18n';

// Fixed display order for the 4 meal-type sections/groups (Story 6.6 AC3) —
// matches the natural chronological order of a day, not enum declaration
// order (which happens to already match, but this is explicit on purpose).
export const MEAL_TYPE_ORDER: MealType[] = [MealType.BREAKFAST, MealType.LUNCH, MealType.DINNER, MealType.SNACK];

// The meal's name in the language in use.
export function mealTypeLabel(type: MealType): string {
  return L().repas.meals[type];
}

// A sensible default for the meal-type picker in QuantitySheet/ManualEntryForm
// so it doesn't start on an arbitrary choice — the same heuristic a person
// uses mentally when logging food ("it's 2pm, this must be lunch"). The user
// can always override it before confirming.
export function guessMealType(): MealType {
  const hour = new Date().getHours();
  if (hour < 11) return MealType.BREAKFAST;
  if (hour < 16) return MealType.LUNCH;
  if (hour < 21) return MealType.DINNER;
  return MealType.SNACK;
}

// A route param naming a meal ("+" on a meal in Santé → Nutrition), or
// undefined when absent/unknown (then the meal is guessed from the time).
export function parseMealType(value: unknown): MealType | undefined {
  const text = Array.isArray(value) ? value[0] : value;
  return MEAL_TYPE_ORDER.find((type) => type === text);
}

// Mel, 2026-09-26: Nutrition's browsed day travels with the add screens.
export function parseDateParam(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : undefined;
}

// "au déjeuner", "à la collation".
export function toMeal(type: MealType): string {
  return L().repas.toMeal(mealTypeLabel(type), type === MealType.SNACK);
}

// A macro typed in a form: blank is 0 (water has 0 calories), but text like
// "abc" is null so the form refuses it instead of saving 0.
export function parseMacro(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return 0;
  const parsed = Number(trimmed.replace(',', '.'));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export type Macros = { calories: number; protein: number; carbs: number; fat: number };

// Macros for `quantity` units from their value for one unit — calories to the
// kcal, the rest to 0.1 g, the same rounding as QuantitySheet.
export function scaleMacros(perUnit: Macros, quantity: number): Macros {
  const round1 = (value: number) => Math.round(value * 10) / 10;
  return {
    calories: Math.round(perUnit.calories * quantity),
    protein: round1(perUnit.protein * quantity),
    carbs: round1(perUnit.carbs * quantity),
    fat: round1(perUnit.fat * quantity),
  };
}
