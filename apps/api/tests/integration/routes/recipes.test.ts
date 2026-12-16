import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

// Epic 14 — recipes: per-portion values, logging as a meal, 10-day expiry.
describe('recipe routes (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherId: string
  let token: string
  let otherToken: string

  const auth = (t = token) => ({ authorization: `Bearer ${t}` })
  const RECIPE = {
    name: 'Porridge',
    portions: 2,
    ingredients: [
      { name: "Flocons d'avoine", grams: 100, calories: 370, protein: 13, carbs: 60, fat: 7 },
      { name: 'Lait demi-écrémé', grams: 400, calories: 46, protein: 3.2, carbs: 4.8, fat: 1.6 },
    ],
  }

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
    const user = await app.prisma.user.create({
      data: { email: `test-recipes-${randomUUID()}@example.com`, passwordHash: 'x' },
    })
    const other = await app.prisma.user.create({
      data: { email: `test-recipes-o-${randomUUID()}@example.com`, passwordHash: 'x' },
    })
    userId = user.id
    otherId = other.id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
  })

  afterAll(async () => {
    await app.prisma.recipe.deleteMany({ where: scopedTo(userId) })
    await app.prisma.mealEntry.deleteMany({ where: scopedTo(userId) })
    await app.prisma.user.delete({ where: { id: userId } })
    await app.prisma.user.delete({ where: { id: otherId } })
    await app.close()
  })

  async function create(body: object = RECIPE) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/recipes',
      headers: auth(),
      payload: body,
    })
    expect(res.statusCode).toBe(200)
    return res.json().data
  }

  it('creates a recipe with per-portion values and a 10-day countdown', async () => {
    const recipe = await create()
    // (370 + 184) / 2 kcal, (13 + 12.8) / 2 g protein.
    expect(recipe.perPortion).toEqual({ calories: 277, protein: 12.9, carbs: 39.6, fat: 6.7 })
    expect(recipe).toMatchObject({ favorite: false, expiresInDays: 10 })
    expect(recipe.ingredients.map((i: { name: string }) => i.name)).toEqual([
      "Flocons d'avoine",
      'Lait demi-écrémé',
    ])
  })

  it('logs portions as a meal entry and restarts the countdown', async () => {
    const recipe = await create()
    await app.prisma.recipe.update({
      where: { id: recipe.id },
      data: { lastUsedAt: new Date(Date.now() - 5 * 86_400_000) },
    })
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/recipes/${recipe.id}/log`,
      headers: auth(),
      payload: { date: '2026-09-24', mealType: 'breakfast', portions: 1.5 },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data).toMatchObject({
      food: 'Porridge',
      calories: 415.5,
      quantity: 1.5,
      unit: 'portions',
    })
    const list = (
      await app.inject({ method: 'GET', url: '/api/v1/recipes', headers: auth() })
    ).json().data
    expect(list.find((r: { id: string }) => r.id === recipe.id).expiresInDays).toBe(10)
  })

  it('deletes a non-favorite recipe unused for 10 days, keeps a favorite', async () => {
    const stale = await create({ ...RECIPE, name: 'Vieille' })
    const kept = await create({ ...RECIPE, name: 'Favorite', favorite: true })
    await app.prisma.recipe.updateMany({
      where: { id: { in: [stale.id, kept.id] } },
      data: { lastUsedAt: new Date(Date.now() - 11 * 86_400_000) },
    })
    const names = (await app.inject({ method: 'GET', url: '/api/v1/recipes', headers: auth() }))
      .json()
      .data.map((r: { name: string }) => r.name)
    expect(names).not.toContain('Vieille')
    expect(names[0]).toBe('Favorite')
  })

  it('replaces ingredients on update, toggles favorite, deletes; another user gets 404', async () => {
    const recipe = await create()
    const put = await app.inject({
      method: 'PUT',
      url: `/api/v1/recipes/${recipe.id}`,
      headers: auth(),
      payload: { ...RECIPE, portions: 1, ingredients: [RECIPE.ingredients[0]] },
    })
    expect(put.json().data).toMatchObject({ portions: 1, perPortion: { calories: 370 } })

    const fav = await app.inject({
      method: 'POST',
      url: `/api/v1/recipes/${recipe.id}/favorite`,
      headers: auth(),
      payload: { favorite: true },
    })
    expect(fav.json().data).toMatchObject({ favorite: true, expiresInDays: null })

    const stolen = await app.inject({
      method: 'DELETE',
      url: `/api/v1/recipes/${recipe.id}`,
      headers: auth(otherToken),
    })
    expect(stolen.statusCode).toBe(404)
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/v1/recipes/${recipe.id}`, headers: auth() }))
        .statusCode,
    ).toBe(200)
  })

  it('rejects a recipe without ingredients', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/recipes',
      headers: auth(),
      payload: { ...RECIPE, ingredients: [] },
    })
    expect(res.statusCode).toBe(400)
  })

  const logPayload = (portions: number, idempotencyKey?: string) => ({
    date: '2026-09-24',
    mealType: 'lunch',
    portions,
    ...(idempotencyKey && { idempotencyKey }),
  })

  it('logs from the raw totals (one rounding) and a retried log with the same key creates one entry', async () => {
    const recipe = await create({
      name: 'Tiers',
      portions: 3,
      ingredients: [{ name: 'X', grams: 100, calories: 100, protein: 10, carbs: 10, fat: 10 }],
    })
    // Per portion 33.3 kcal, but 3 portions = the whole recipe = 100, not 99.9.
    const key = randomUUID()
    const url = `/api/v1/recipes/${recipe.id}/log`
    const first = await app.inject({
      method: 'POST',
      url,
      headers: auth(),
      payload: logPayload(3, key),
    })
    expect(first.statusCode).toBe(200)
    expect(first.json().data.calories).toBe(100)
    const retry = await app.inject({
      method: 'POST',
      url,
      headers: auth(),
      payload: logPayload(3, key),
    })
    expect(retry.statusCode).toBe(200)
    expect(retry.json().data.id).toBe(first.json().data.id)
    expect(await app.prisma.mealEntry.count({ where: { userId, food: 'Tiers' } })).toBe(1)
  })

  it('refuses a log above the meal-entry ceiling', async () => {
    const recipe = await create({
      name: 'Énorme',
      portions: 1,
      ingredients: [{ name: 'Y', grams: 20_000, calories: 20_000, protein: 0, carbs: 0, fat: 0 }],
    })
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/recipes/${recipe.id}/log`,
      headers: auth(),
      payload: logPayload(1),
    })
    expect(res.statusCode).toBe(400)
  })

  it("hides another user's recipe and an expired one from log / favorite", async () => {
    const recipe = await create({ ...RECIPE, name: 'Privée' })
    const other = await app.inject({
      method: 'POST',
      url: `/api/v1/recipes/${recipe.id}/log`,
      headers: auth(otherToken),
      payload: logPayload(1),
    })
    expect(other.statusCode).toBe(404)
    const otherFav = await app.inject({
      method: 'POST',
      url: `/api/v1/recipes/${recipe.id}/favorite`,
      headers: auth(otherToken),
      payload: { favorite: true },
    })
    expect(otherFav.statusCode).toBe(404)

    // Expired but not yet purged (the list was not read): cannot be revived by id.
    await app.prisma.recipe.update({
      where: { id: recipe.id },
      data: { lastUsedAt: new Date(Date.now() - 11 * 86_400_000) },
    })
    const expiredLog = await app.inject({
      method: 'POST',
      url: `/api/v1/recipes/${recipe.id}/log`,
      headers: auth(),
      payload: logPayload(1),
    })
    expect(expiredLog.statusCode).toBe(404)
    const expiredFav = await app.inject({
      method: 'POST',
      url: `/api/v1/recipes/${recipe.id}/favorite`,
      headers: auth(),
      payload: { favorite: true },
    })
    expect(expiredFav.statusCode).toBe(404)
  })
})
