import { Q } from '@nozbe/watermelondb';
import type { FavoriteFood, IngredientResult, ItemOrigin, Recipe, RecipeDraft, SaveRecipeRequest } from '@nexus/types';
import { database } from './database';
import { newId } from './id';
import { runSync } from './sync-executor';
import type { RecipeModel } from './models/RecipeModel';
import type { RecipeDraftModel } from './models/RecipeDraftModel';
import type { FavoriteFoodModel } from './models/FavoriteFoodModel';

// Story 26.2: recipes, the AI's recipe drafts and favorite foods live on the
// phone; local-sync.ts sends the changes and brings the server's back. The
// computed fields follow apps/api/src/services/recipe-service.ts.

// A non-favorite recipe unused this long is gone (the server purges it).
const RECIPE_TTL_DAYS = 10;
const DAY_MS = 86_400_000;

const alive = Q.where('deleted', Q.notEq(true));
const round1 = (value: number) => Math.round(value * 10) / 10;

function touch(record: { syncKey: string | null; pendingSync: boolean; updatedAt: Date }): void {
  record.syncKey = newId();
  record.pendingSync = true;
  record.updatedAt = new Date();
}

function toApiRecipe(recipe: RecipeModel, now: number): Recipe {
  const total = recipe.ingredients.reduce(
    (sum, ing) => ({
      calories: sum.calories + (ing.calories * ing.grams) / 100,
      protein: sum.protein + (ing.protein * ing.grams) / 100,
      carbs: sum.carbs + (ing.carbs * ing.grams) / 100,
      fat: sum.fat + (ing.fat * ing.grams) / 100,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
  const expiresAt = recipe.lastUsedAt.getTime() + RECIPE_TTL_DAYS * DAY_MS;
  return {
    id: recipe.id,
    name: recipe.name,
    portions: recipe.portions,
    favorite: recipe.favorite,
    lastUsedAt: recipe.lastUsedAt.toISOString(),
    expiresInDays: recipe.favorite ? null : Math.max(0, Math.ceil((expiresAt - now) / DAY_MS)),
    ingredients: recipe.ingredients,
    perPortion: {
      calories: round1(total.calories / recipe.portions),
      protein: round1(total.protein / recipe.portions),
      carbs: round1(total.carbs / recipe.portions),
      fat: round1(total.fat / recipe.portions),
    },
  };
}

function isExpired(recipe: RecipeModel, now: number): boolean {
  return !recipe.favorite && recipe.lastUsedAt.getTime() < now - RECIPE_TTL_DAYS * DAY_MS;
}

// Favorites first, then the latest used; the expired ones hidden.
export async function listRecipes(): Promise<Recipe[]> {
  const now = Date.now();
  const rows = await database.get<RecipeModel>('recipes').query(alive).fetch();
  return rows
    .filter((recipe) => !isExpired(recipe, now))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.lastUsedAt.getTime() - a.lastUsedAt.getTime())
    .map((recipe) => toApiRecipe(recipe, now));
}

function writeRecipe(recipe: RecipeModel, input: SaveRecipeRequest): void {
  recipe.name = input.name.trim();
  recipe.portions = input.portions;
  if (input.favorite !== undefined) recipe.favorite = input.favorite;
  recipe.ingredients = input.ingredients;
  // Editing counts as a use, as on the server.
  recipe.lastUsedAt = new Date();
}

async function createRecipeRecord(input: SaveRecipeRequest): Promise<string> {
  const id = newId();
  await database.get<RecipeModel>('recipes').create((recipe) => {
    recipe._raw.id = id;
    recipe.favorite = false;
    recipe.deleted = false;
    writeRecipe(recipe, input);
    touch(recipe);
  });
  return id;
}

export async function saveRecipe(id: string | undefined, input: SaveRecipeRequest): Promise<string> {
  let savedId = id ?? '';
  await database.write(async () => {
    if (!id) {
      savedId = await createRecipeRecord(input);
      return;
    }
    const recipe = await database.get<RecipeModel>('recipes').find(id);
    await recipe.update((r) => {
      writeRecipe(r, input);
      touch(r);
    });
  });
  void runSync();
  return savedId;
}

async function updateRecipe(id: string, change: (recipe: RecipeModel) => void): Promise<void> {
  await database.write(async () => {
    const recipe = await database.get<RecipeModel>('recipes').find(id);
    await recipe.update((r) => {
      change(r);
      touch(r);
    });
  });
  void runSync();
}

export function setRecipeFavorite(id: string, favorite: boolean): Promise<void> {
  return updateRecipe(id, (recipe) => {
    recipe.favorite = favorite;
  });
}

export function removeRecipe(id: string): Promise<void> {
  return updateRecipe(id, (recipe) => {
    recipe.deleted = true;
  });
}

// Logged as a meal: restarts its 10-day countdown.
export function markRecipeUsed(id: string): Promise<void> {
  return updateRecipe(id, (recipe) => {
    recipe.lastUsedAt = new Date();
  });
}

function toApiDraft(draft: RecipeDraftModel): RecipeDraft {
  return {
    id: draft.id,
    name: draft.name,
    portions: draft.portions,
    ingredients: draft.ingredients,
    origin: draft.origin as ItemOrigin,
    sourceNoteId: draft.sourceNoteId,
    createdAt: draft.createdAt.toISOString(),
  };
}

export async function listRecipeDrafts(): Promise<RecipeDraft[]> {
  const rows = await database
    .get<RecipeDraftModel>('recipe_drafts')
    .query(alive, Q.sortBy('created_at', Q.desc))
    .fetch();
  return rows.map(toApiDraft);
}

export async function getRecipeDraft(id: string): Promise<RecipeDraft | null> {
  const [draft] = await database.get<RecipeDraftModel>('recipe_drafts').query(Q.where('id', id), alive).fetch();
  return draft ? toApiDraft(draft) : null;
}

async function discardDraftRecord(id: string): Promise<void> {
  const draft = await database.get<RecipeDraftModel>('recipe_drafts').find(id);
  await draft.update((r) => {
    r.deleted = true;
    touch(r);
  });
}

// The draft becomes a recipe: both changes in one write, sent together.
export async function saveDraftAsRecipe(draftId: string, input: SaveRecipeRequest): Promise<string> {
  let id = '';
  await database.write(async () => {
    id = await createRecipeRecord(input);
    await discardDraftRecord(draftId);
  });
  void runSync();
  return id;
}

export async function removeRecipeDraft(id: string): Promise<void> {
  await database.write(() => discardDraftRecord(id));
  void runSync();
}

export async function listFavoriteFoods(): Promise<FavoriteFood[]> {
  const rows = await database.get<FavoriteFoodModel>('favorite_foods').query(alive, Q.sortBy('name', Q.asc)).fetch();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    calories: row.calories,
    protein: row.protein,
    carbs: row.carbs,
    fat: row.fat,
    ...(row.source === 'ciqual' || row.source === 'openfoodfacts' ? { source: row.source } : {}),
    ...(row.servingGrams ? { servingGrams: row.servingGrams } : {}),
    ...(row.servingLabel ? { servingLabel: row.servingLabel } : {}),
  }));
}

// Adds the food, or removes its favorite when there is one (one per name).
export async function toggleFavoriteFood(food: IngredientResult): Promise<void> {
  await database.write(async () => {
    const collection = database.get<FavoriteFoodModel>('favorite_foods');
    const [row] = await collection.query(Q.where('name', food.name)).fetch();
    if (row && !row.deleted) {
      await row.update((r) => {
        r.deleted = true;
        touch(r);
      });
      return;
    }
    const fill = (r: FavoriteFoodModel): void => {
      r.name = food.name;
      r.calories = food.calories;
      r.protein = food.protein;
      r.carbs = food.carbs;
      r.fat = food.fat;
      r.source = food.source ?? null;
      r.servingLabel = food.servingLabel ?? null;
      r.servingGrams = food.servingGrams ?? null;
      r.deleted = false;
      touch(r);
    };
    if (row) {
      await row.update(fill);
      return;
    }
    await collection.create((r) => {
      r._raw.id = newId();
      fill(r);
    });
  });
  void runSync();
}
