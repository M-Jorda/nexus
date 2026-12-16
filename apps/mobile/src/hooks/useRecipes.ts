import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LogRecipeRequest, Recipe, SaveRecipeRequest } from '@nexus/types';
import * as recipesRepo from '../offline/recipes-repo';
import { createMealEntryOffline } from './useNutrition';
import { newId } from '../offline/id';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';

// Story 26.2: recipes live on the phone (offline/recipes-repo.ts).
const KEY = ['recipes'];

export function useRecipes() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: KEY, queryFn: () => recipesRepo.listRecipes() });
}

export function useSaveRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: SaveRecipeRequest }) => recipesRepo.saveRecipe(id, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export function useFavoriteRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, favorite }: { id: string; favorite: boolean }) => recipesRepo.setRecipeFavorite(id, favorite),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export function useDeleteRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => recipesRepo.removeRecipe(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

// Adds portions of a recipe to a meal — the same meal entry the server made
// (its per-portion values), sent by the sync — and restarts its 10 days.
export function useLogRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input, recipe }: { id: string; input: LogRecipeRequest; recipe?: Recipe }) => {
      const source = recipe ?? (await recipesRepo.listRecipes()).find((candidate) => candidate.id === id);
      if (!source) throw new Error('Recipe not found');
      const round1 = (value: number) => Math.round(value * 10) / 10;
      await createMealEntryOffline(
        {
          date: input.date,
          mealType: input.mealType,
          food: source.name,
          calories: round1(source.perPortion.calories * input.portions),
          protein: round1(source.perPortion.protein * input.portions),
          carbs: round1(source.perPortion.carbs * input.portions),
          fat: round1(source.perPortion.fat * input.portions),
          quantity: input.portions,
          unit: input.portions > 1 ? 'portions' : 'portion',
        },
        input.idempotencyKey ?? newId(),
      );
      await recipesRepo.markRecipeUsed(id);
      return null;
    },
    onSuccess: (_entry, { input }) => {
      queryClient.invalidateQueries({ queryKey: ['nutrition', 'logs', input.date] });
      queryClient.invalidateQueries({ queryKey: ['weight', 'estimate'] });
      queryClient.invalidateQueries({ queryKey: ['nutrition', 'summary'] });
      queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
}

// Mel, 2026-11-04: moved from useMemoire (feature « repas »). Same cache keys
// as before, under « memoire », so every refresh still reaches them.
function useInvalidateDrafts() {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: ['memoire', 'recipe-drafts'] });
    await queryClient.invalidateQueries({ queryKey: ['memoire', 'recipe-draft'] });
  };
}

// Story 26.2: the AI's recipe drafts live on the phone (offline/recipes-repo.ts).
export function useRecipeDrafts() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['memoire', 'recipe-drafts'], queryFn: () => recipesRepo.listRecipeDrafts() });
}

export function useRecipeDraft(id: string) {
  return useQuery({
    queryKey: ['memoire', 'recipe-draft', id],
    queryFn: async () => {
      const draft = await recipesRepo.getRecipeDraft(id);
      if (!draft) throw new Error('Recipe draft not found');
      return draft;
    },
    enabled: id.length > 0,
  });
}

export function useSaveRecipeDraft() {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateDrafts();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SaveRecipeRequest }) => recipesRepo.saveDraftAsRecipe(id, input),
    onSuccess: async () => {
      await invalidate();
      await queryClient.invalidateQueries({ queryKey: ['recipes'] });
    },
  });
}

export function useDeleteRecipeDraft() {
  const invalidate = useInvalidateDrafts();
  return useMutation({ mutationFn: (id: string) => recipesRepo.removeRecipeDraft(id), onSuccess: invalidate });
}
