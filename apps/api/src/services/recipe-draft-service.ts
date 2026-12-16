import type { FastifyInstance } from 'fastify'
import type { RecipeDraft as PrismaDraft } from '@prisma/client'
import type { ItemOrigin, Recipe, RecipeDraft, RecipeDraftIngredient } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import type { SaveRecipeInput } from '../schemas/recipe-schema.js'
import * as recipeService from './recipe-service.js'

// Epic 18 (FR-38) — recipes the AI heard, waiting for Mel's review. Saving
// goes through the regular recipe service (its validation, its 10-day rule);
// the draft is deleted only once the recipe exists.

const notFound = () => new NexusError('RECIPE_DRAFT_NOT_FOUND', 404, 'Recipe draft not found')

function toApiDraft(draft: PrismaDraft): RecipeDraft {
  return {
    id: draft.id,
    name: draft.name,
    portions: draft.portions,
    ingredients: (draft.ingredients as unknown as RecipeDraftIngredient[]) ?? [],
    origin: draft.origin as ItemOrigin,
    sourceNoteId: draft.sourceNoteId,
    createdAt: draft.createdAt.toISOString(),
  }
}

export async function list(fastify: FastifyInstance, userId: string): Promise<RecipeDraft[]> {
  const rows = await fastify.prisma.recipeDraft.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  })
  return rows.map(toApiDraft)
}

export async function get(
  fastify: FastifyInstance,
  userId: string,
  id: string,
): Promise<RecipeDraft> {
  const row = await fastify.prisma.recipeDraft.findFirst({ where: { id, userId } })
  if (!row) {
    throw notFound()
  }
  return toApiDraft(row)
}

export async function save(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  body: SaveRecipeInput,
): Promise<Recipe> {
  await get(fastify, userId, id)
  const recipe = await recipeService.create(fastify, userId, body)
  await fastify.prisma.recipeDraft.deleteMany({ where: { id, userId } })
  return recipe
}

export async function remove(fastify: FastifyInstance, userId: string, id: string): Promise<void> {
  const result = await fastify.prisma.recipeDraft.deleteMany({ where: { id, userId } })
  if (result.count === 0) {
    throw notFound()
  }
}
