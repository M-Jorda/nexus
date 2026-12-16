import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import type { Recipe as PrismaRecipe, RecipeIngredient as PrismaIngredient } from '@prisma/client'
import type { MealEntry, Recipe } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import type { LogRecipeInput, SaveRecipeInput } from '../schemas/recipe-schema.js'
import * as nutritionService from './nutrition-service.js'

// Epic 14 — a non-favorite recipe unused for this long is deleted.
const RECIPE_TTL_DAYS = 10
const DAY_MS = 86_400_000

const round1 = (value: number) => Math.round(value * 10) / 10

// Raw (unrounded) totals of the whole recipe.
function recipeTotals(ingredients: PrismaIngredient[]) {
  return ingredients.reduce(
    (sum, ing) => ({
      calories: sum.calories + (ing.calories * ing.grams) / 100,
      protein: sum.protein + (ing.protein * ing.grams) / 100,
      carbs: sum.carbs + (ing.carbs * ing.grams) / 100,
      fat: sum.fat + (ing.fat * ing.grams) / 100,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  )
}

const notFound = () => new NexusError('RECIPE_NOT_FOUND', 404, 'Recipe not found')

// Same per-entry ceiling as a meal entry (nutrition-schema.ts nutrientSchema).
const MAX_NUTRIENT = 20_000

function toApiRecipe(
  recipe: PrismaRecipe & { ingredients: PrismaIngredient[] },
  now: Date,
): Recipe {
  const total = recipeTotals(recipe.ingredients)
  const expiresAt = recipe.lastUsedAt.getTime() + RECIPE_TTL_DAYS * DAY_MS
  return {
    id: recipe.id,
    name: recipe.name,
    portions: recipe.portions,
    favorite: recipe.favorite,
    lastUsedAt: recipe.lastUsedAt.toISOString(),
    expiresInDays: recipe.favorite
      ? null
      : Math.max(0, Math.ceil((expiresAt - now.getTime()) / DAY_MS)),
    ingredients: [...recipe.ingredients]
      .sort((a, b) => a.position - b.position)
      .map(({ name, grams, calories, protein, carbs, fat }) => ({
        name,
        grams,
        calories,
        protein,
        carbs,
        fat,
      })),
    perPortion: {
      calories: round1(total.calories / recipe.portions),
      protein: round1(total.protein / recipe.portions),
      carbs: round1(total.carbs / recipe.portions),
      fat: round1(total.fat / recipe.portions),
    },
  }
}

// Owned and not expired: a non-favorite past its 10 days is gone even if the
// list (which purges) has not been read since — it cannot be logged,
// favorited or edited back to life by id.
async function findOwned(fastify: FastifyInstance, userId: string, id: string, now = new Date()) {
  const cutoff = new Date(now.getTime() - RECIPE_TTL_DAYS * DAY_MS)
  const recipe = await fastify.prisma.recipe.findFirst({
    where: { id, userId, OR: [{ favorite: true }, { lastUsedAt: { gte: cutoff } }] },
    include: { ingredients: true },
  })
  if (!recipe) {
    throw notFound()
  }
  return recipe
}

// Deleted between the ownership check and the write (other device, purge).
function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'
}

// Expired recipes are purged here: nobody can see them in between.
export async function list(
  fastify: FastifyInstance,
  userId: string,
  now = new Date(),
): Promise<Recipe[]> {
  await fastify.prisma.recipe.deleteMany({
    where: {
      userId,
      favorite: false,
      lastUsedAt: { lt: new Date(now.getTime() - RECIPE_TTL_DAYS * DAY_MS) },
    },
  })
  const recipes = await fastify.prisma.recipe.findMany({
    where: { userId },
    include: { ingredients: true },
    orderBy: [{ favorite: 'desc' }, { lastUsedAt: 'desc' }],
  })
  return recipes.map((recipe) => toApiRecipe(recipe, now))
}

const ingredientRows = (body: SaveRecipeInput) =>
  body.ingredients.map((ingredient, position) => ({ ...ingredient, position }))

export async function create(
  fastify: FastifyInstance,
  userId: string,
  body: SaveRecipeInput,
): Promise<Recipe> {
  const recipe = await fastify.prisma.recipe.create({
    data: {
      userId,
      name: body.name,
      portions: body.portions,
      favorite: body.favorite ?? false,
      ingredients: { create: ingredientRows(body) },
    },
    include: { ingredients: true },
  })
  return toApiRecipe(recipe, new Date())
}

// Replaces the whole recipe (ingredients included); editing counts as a use.
export async function update(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  body: SaveRecipeInput,
): Promise<Recipe> {
  await findOwned(fastify, userId, id)
  const recipe = await fastify.prisma
    .$transaction(async (tx) => {
      await tx.recipeIngredient.deleteMany({ where: { recipeId: id } })
      return tx.recipe.update({
        where: { id },
        data: {
          name: body.name,
          portions: body.portions,
          ...(body.favorite !== undefined && { favorite: body.favorite }),
          lastUsedAt: new Date(),
          ingredients: { create: ingredientRows(body) },
        },
        include: { ingredients: true },
      })
    })
    .catch((error: unknown) => {
      throw isRecordNotFound(error) ? notFound() : error
    })
  return toApiRecipe(recipe, new Date())
}

export async function setFavorite(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  favorite: boolean,
) {
  await findOwned(fastify, userId, id)
  // Unfavoriting restarts the 10 days rather than deleting it at once.
  const { count } = await fastify.prisma.recipe.updateMany({
    where: { id, userId },
    data: { favorite, lastUsedAt: new Date() },
  })
  if (count === 0) throw notFound()
  return toApiRecipe(await findOwned(fastify, userId, id), new Date())
}

export async function remove(fastify: FastifyInstance, userId: string, id: string): Promise<void> {
  const { count } = await fastify.prisma.recipe.deleteMany({ where: { id, userId } })
  if (count === 0) throw notFound()
}

// Adds `portions` of the recipe as a meal entry and bumps its last use.
// Values are computed from the raw totals (one rounding), checked against the
// meal-entry ceiling, and the entry goes through the idempotency ledger.
export async function log(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  body: LogRecipeInput,
): Promise<MealEntry> {
  const owned = await findOwned(fastify, userId, id)
  const total = recipeTotals(owned.ingredients)
  const share = body.portions / owned.portions
  const values = {
    calories: round1(total.calories * share),
    protein: round1(total.protein * share),
    carbs: round1(total.carbs * share),
    fat: round1(total.fat * share),
  }
  if (Object.values(values).some((value) => value > MAX_NUTRIENT)) {
    throw new NexusError('RECIPE_ENTRY_TOO_LARGE', 400, 'Logged values exceed the meal entry limit')
  }
  const entry = await nutritionService.createEntry(fastify, userId, {
    date: body.date,
    mealType: body.mealType,
    food: owned.name,
    ...values,
    quantity: body.portions,
    unit: body.portions > 1 ? 'portions' : 'portion',
    idempotencyKey: body.idempotencyKey,
  })
  // Scoped and count-based: a recipe deleted meanwhile must not turn a
  // created meal entry into a 500.
  await fastify.prisma.recipe.updateMany({
    where: { id, userId },
    data: { lastUsedAt: new Date() },
  })
  return entry
}
