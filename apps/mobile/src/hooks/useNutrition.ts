import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateMealEntryRequest,
  IngredientResult,
  MealEntry,
  NutritionLogResponse,
  UpdateMealEntryRequest,
} from '@nexus/types';
import * as nutritionApi from '../api/nutrition.api';
import { BarcodeNotFoundError } from '../api/nutrition.api';
import { lookupBarcodeOnline, searchOpenFoodFactsOnline } from '../lib/open-food-facts';
import * as mealsRepo from '../offline/meals-repo';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';
import { shouldAttemptNetwork } from '../offline/reachability';
import { searchLocalCiqual } from '../lib/ciqual-local';
import { rankFoods } from '../lib/food-rank';
import { locale } from '../i18n';

function sumTotals(entries: MealEntry[]): NutritionLogResponse['totals'] {
  return entries.reduce(
    (totals, entry) => ({
      calories: totals.calories + entry.calories,
      protein: totals.protein + entry.protein,
      carbs: totals.carbs + entry.carbs,
      fat: totals.fat + entry.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
}

// Story 26.6: meals live on the phone (offline/meals-repo.ts); the day's
// totals are summed over them.
export function useNutritionLog(date: string, options?: { enabled?: boolean }) {
  useRefreshLocalOnSync();
  return useQuery({
    queryKey: ['nutrition', 'logs', date],
    queryFn: async (): Promise<NutritionLogResponse> => {
      const entries = await mealsRepo.listMealsOn(date);
      return { entries, totals: sumTotals(entries) };
    },
    enabled: options?.enabled ?? true,
  });
}

// Mel, 2026-11-25 (« qu'importe la langue de l'app, toutes les langues »):
// the generic foods from the CIQUAL table shipped in the app, matched in every
// language; the packaged ones asked to Open Food Facts by the phone itself
// (internet), by the PC when the phone can't reach it — its own CIQUAL left
// out, the same table. Raw foods first, empty ones not listed (food-rank.ts).
async function searchProducts(query: string): Promise<IngredientResult[]> {
  try {
    return await searchOpenFoodFactsOnline(query);
  } catch (err) {
    if (!shouldAttemptNetwork()) throw err;
    return (await nutritionApi.searchIngredients(query)).filter((food) => food.source !== 'ciqual');
  }
}

export function useIngredientSearch(query: string) {
  return useQuery({
    queryKey: ['nutrition', 'search', locale(), query],
    queryFn: async () => {
      const generic = searchLocalCiqual(query);
      const products = await searchProducts(query).catch((err: unknown) => {
        // Nothing to show at all: the error said (« no connection »).
        if (generic.length === 0) throw err;
        return [] as IngredientResult[];
      });
      return rankFoods([...generic, ...products]);
    },
    enabled: query.length > 0,
    staleTime: 30_000,
    retry: false,
  });
}

// Story 29.2: Open Food Facts straight from the phone (internet, not the PC);
// the PC's lookup only when that call can't be made (no internet, the PC on
// the home network). An unknown product is unknown to both.
export function useBarcodeLookup() {
  return useMutation({
    mutationFn: async (code: string) => {
      try {
        return await lookupBarcodeOnline(code);
      } catch (err) {
        if (err instanceof BarcodeNotFoundError || !shouldAttemptNetwork()) throw err;
        return nutritionApi.getBarcode(code);
      }
    },
  });
}

// A meal entry written on the phone (recipes log theirs through this too).
export async function createMealEntryOffline(input: CreateMealEntryRequest, id: string): Promise<void> {
  await mealsRepo.createMeal(input, id);
}

// Meals change the energy balance (Epic 13).
function useInvalidateMeals() {
  const queryClient = useQueryClient();
  return (date: string) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['nutrition', 'logs', date] }),
      queryClient.invalidateQueries({ queryKey: ['weight', 'estimate'] }),
      queryClient.invalidateQueries({ queryKey: ['nutrition', 'summary'] }),
    ]);
}

export function useCreateMealEntry() {
  const invalidate = useInvalidateMeals();
  return useMutation({
    mutationFn: (input: CreateMealEntryRequest): Promise<MealEntry> => mealsRepo.createMeal(input),
    onSuccess: (_entry, variables) => invalidate(variables.date),
  });
}

export function useUpdateMealEntry() {
  const invalidate = useInvalidateMeals();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string } & UpdateMealEntryRequest) => mealsRepo.updateMeal(id, input),
    // The entry may have moved to another day: every day's log.
    onSuccess: (entry) =>
      Promise.all([invalidate(entry.date), queryClient.invalidateQueries({ queryKey: ['nutrition', 'logs'] })]),
  });
}

export function useDeleteMealEntry() {
  const invalidate = useInvalidateMeals();
  return useMutation({
    mutationFn: ({ id }: { id: string; date: string }): Promise<void> => mealsRepo.deleteMeal(id),
    onSuccess: (_data, variables) => invalidate(variables.date),
  });
}

// Story 27.1: summed on the phone from its own meals.
export function useNutritionSummary(from: string, to: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['nutrition', 'summary', from, to],
    queryFn: () => mealsRepo.summaryBetween(from, to),
    enabled: options?.enabled ?? true,
  });
}
