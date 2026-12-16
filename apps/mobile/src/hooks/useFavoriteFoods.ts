import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FavoriteFood, IngredientResult } from '@nexus/types';
import * as recipesRepo from '../offline/recipes-repo';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';

// Story 26.2: favorite foods live on the phone (offline/recipes-repo.ts).
const KEY = ['favorite-foods'];

export function useFavoriteFoods() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: KEY, queryFn: () => recipesRepo.listFavoriteFoods() });
}

// The favorite matching a food, by name (one favorite per name).
export function findFavorite(favorites: FavoriteFood[] | undefined, food: IngredientResult): FavoriteFood | undefined {
  return favorites?.find((favorite) => favorite.name === food.name);
}

// Adds the food, or removes its favorite when there is one.
export function useToggleFavoriteFood() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ food }: { food: IngredientResult; favorite: FavoriteFood | undefined }) =>
      recipesRepo.toggleFavoriteFood(food),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}
