import type { IngredientResult } from '@nexus/types';

// Mel, 2026-11-25 — « les premiers produits à apparaître lors de la recherche,
// toujours les produits bruts, avant les produits transformés »: the generic
// raw foods (CIQUAL « cru »), then the unprocessed products (NOVA 1), the
// other generic foods, the products by NOVA group (2, 3, 4), those whose group
// isn't known last. The search's own order kept within each.
// « Toutes les entrées vides ne servent à rien »: a food with every value at 0
// isn't listed.
function tier(food: IngredientResult): number {
  if (food.source === 'ciqual') return food.raw ? 0 : 2;
  if (food.nova === 1) return 1;
  if (food.nova === 2 || food.nova === 3 || food.nova === 4) return food.nova + 1;
  return 6;
}

export function hasValues(food: IngredientResult): boolean {
  return [food.calories, food.protein, food.carbs, food.fat].some(Boolean);
}

export function rankFoods(foods: IngredientResult[]): IngredientResult[] {
  return foods
    .filter(hasValues)
    .map((food, index) => ({ food, index, tier: tier(food) }))
    .sort((a, b) => a.tier - b.tier || a.index - b.index)
    .map(({ food }) => food);
}
