import type { FastifyInstance } from 'fastify'
import type { FavoriteFood as PrismaFavoriteFood } from '@prisma/client'
import type { FavoriteFood } from '@nexus/types'
import type { FavoriteFoodInput } from '../schemas/nutrition-schema.js'
import { NexusError } from '../lib/nexus-error.js'

// Mel, 2026-09-29 — foods kept in favorites, listed first in the ingredient
// search. One per name: favoriting it again refreshes its values.

function toDto(row: PrismaFavoriteFood): FavoriteFood {
  return {
    id: row.id,
    name: row.name,
    calories: row.calories,
    protein: row.protein,
    carbs: row.carbs,
    fat: row.fat,
    ...(row.source === 'ciqual' || row.source === 'openfoodfacts' ? { source: row.source } : {}),
    ...(row.servingGrams ? { servingGrams: row.servingGrams } : {}),
    ...(row.servingLabel ? { servingLabel: row.servingLabel } : {}),
  }
}

export async function list(fastify: FastifyInstance, userId: string): Promise<FavoriteFood[]> {
  const rows = await fastify.prisma.favoriteFood.findMany({
    where: { userId },
    orderBy: { name: 'asc' },
  })
  return rows.map(toDto)
}

export async function save(
  fastify: FastifyInstance,
  userId: string,
  body: FavoriteFoodInput,
): Promise<FavoriteFood> {
  const values = {
    calories: body.calories,
    protein: body.protein,
    carbs: body.carbs,
    fat: body.fat,
    source: body.source ?? null,
    servingLabel: body.servingLabel ?? null,
    servingGrams: body.servingGrams ?? null,
  }
  const row = await fastify.prisma.favoriteFood.upsert({
    where: { userId_name: { userId, name: body.name } },
    create: { userId, name: body.name, ...values },
    update: values,
  })
  return toDto(row)
}

export async function remove(fastify: FastifyInstance, userId: string, id: string): Promise<void> {
  const { count } = await fastify.prisma.favoriteFood.deleteMany({ where: { id, userId } })
  if (count === 0) {
    throw new NexusError('FAVORITE_FOOD_NOT_FOUND', 404, 'Favorite food not found')
  }
}
