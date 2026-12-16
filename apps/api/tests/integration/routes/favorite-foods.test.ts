import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

// Mel, 2026-09-29 — foods kept in favorites (search / barcode), per 100 g.
describe('favorite food routes (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherId: string
  let token: string
  let otherToken: string

  const auth = (t = token) => ({ authorization: `Bearer ${t}` })
  const SKYR = { name: 'Skyr nature', calories: 63, protein: 11, carbs: 4, fat: 0.2, source: 'openfoodfacts' }
  const url = '/api/v1/nutrition/favorites'

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
    const user = await app.prisma.user.create({
      data: { email: `test-favfood-${randomUUID()}@example.com`, passwordHash: 'x' },
    })
    const other = await app.prisma.user.create({
      data: { email: `test-favfood-o-${randomUUID()}@example.com`, passwordHash: 'x' },
    })
    userId = user.id
    otherId = other.id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
  })

  afterAll(async () => {
    await app.prisma.favoriteFood.deleteMany({ where: scopedTo(userId) })
    await app.prisma.user.delete({ where: { id: userId } })
    await app.prisma.user.delete({ where: { id: otherId } })
    await app.close()
  })

  it('adds a favorite, refreshes it by name without a duplicate, lists it', async () => {
    const first = await app.inject({ method: 'POST', url, headers: auth(), payload: SKYR })
    expect(first.statusCode).toBe(200)
    expect(first.json().data).toMatchObject(SKYR)
    const again = await app.inject({ method: 'POST', url, headers: auth(), payload: { ...SKYR, calories: 65 } })
    expect(again.json().data.id).toBe(first.json().data.id)
    const list = await app.inject({ method: 'GET', url, headers: auth() })
    expect(list.json().data).toEqual([{ ...SKYR, calories: 65, id: first.json().data.id }])
  })

  it("is private: another user neither sees nor deletes it", async () => {
    const list = await app.inject({ method: 'GET', url, headers: auth(otherToken) })
    expect(list.json().data).toEqual([])
    const [favorite] = (await app.inject({ method: 'GET', url, headers: auth() })).json().data
    const res = await app.inject({ method: 'DELETE', url: `${url}/${favorite.id}`, headers: auth(otherToken) })
    expect(res.statusCode).toBe(404)
  })

  it('removes it', async () => {
    const [favorite] = (await app.inject({ method: 'GET', url, headers: auth() })).json().data
    const res = await app.inject({ method: 'DELETE', url: `${url}/${favorite.id}`, headers: auth() })
    expect(res.statusCode).toBe(200)
    expect((await app.inject({ method: 'GET', url, headers: auth() })).json().data).toEqual([])
  })

  it('rejects bad input', async () => {
    const res = await app.inject({ method: 'POST', url, headers: auth(), payload: { ...SKYR, calories: -1 } })
    expect(res.statusCode).toBe(400)
  })
})
