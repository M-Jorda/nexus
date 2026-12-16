import {
  defaultPortion,
  foodPortions,
  PORTION_LABEL_MAX,
  type FoodPortion,
  type IngredientResult,
  type MealEntry,
} from '@nexus/types';
import { L, locale } from '../i18n';

// Mel, 2026-11-12 — a food logged by its portion (« 2 barres », « 1 oignon
// moyen »), not weighed: the portions of packages/types/src/food-portions.ts,
// worded in the app's language.

export interface Portion {
  // What the entry's unit says: « barre », « moyen », « gousse ».
  label: string;
  grams: number;
  kind: FoodPortion['kind'];
}

export function portionsOf(food: IngredientResult): Portion[] {
  return foodPortions(food, locale()).map((portion) => ({
    label: portionLabel(portion),
    grams: portion.grams,
    kind: portion.kind,
  }));
}

function portionLabel(portion: FoodPortion): string {
  const label =
    portion.kind === 'small' || portion.kind === 'medium' || portion.kind === 'large'
      ? L().repas.portion.size(portion.kind, portion.feminine === true)
      : (portion.label ?? L().repas.portion.serving);
  return label.slice(0, PORTION_LABEL_MAX).trim();
}

// The one a tap adds: the serving, the medium one, the piece.
export function usualPortion(food: IngredientResult): Portion | undefined {
  const portions = portionsOf(food);
  const best = defaultPortion(foodPortions(food, locale()));
  return portions.find((portion) => portion.kind === best?.kind) ?? portions[0];
}

export type FoodEntry = Pick<
  MealEntry,
  'food' | 'calories' | 'protein' | 'carbs' | 'fat' | 'quantity' | 'unit' | 'estimated'
>;

const round1 = (value: number) => Math.round(value * 10) / 10;

// A food (values per 100 g) eaten: `count` portions of `grams` each, logged
// as « count unit »; in grams, count is the grams and unit « g ».
export function foodEntry(food: IngredientResult, count: number, unit: string, grams: number): FoodEntry {
  const factor = (count * grams) / 100;
  return {
    food: food.name,
    calories: Math.round(food.calories * factor),
    protein: round1(food.protein * factor),
    carbs: round1(food.carbs * factor),
    fat: round1(food.fat * factor),
    quantity: count,
    unit,
    estimated: false,
  };
}

// One tap on a food's ＋: one usual portion, or 100 g.
export function usualEntry(food: IngredientResult): FoodEntry {
  const portion = usualPortion(food);
  return portion ? foodEntry(food, 1, portion.label, portion.grams) : foodEntry(food, 100, 'g', 1);
}
