import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

const TEST_EMAIL = `test-nutrition-${randomUUID()}@example.com`
const TEST_PASSWORD = 'correct-horse-battery-staple'

describe('nutrition routes (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let accessToken: string

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    const { hashPassword } = await import('../../../src/lib/password.js')

    app = buildApp()
    await app.ready()

    const passwordHash = await hashPassword(TEST_PASSWORD)
    const user = await app.prisma.user.create({ data: { email: TEST_EMAIL, passwordHash } })
    userId = user.id

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: TEST_EMAIL, password: TEST_PASSWORD },
    })
    accessToken = loginRes.json().data.accessToken
  })

  afterAll(async () => {
    await app.prisma.mealEntry.deleteMany({ where: scopedTo(userId) })
    await app.redis.del(`refresh:${userId}`)
    await app.prisma.user.delete({ where: { id: userId } })
    await app.close()
  })

  function authHeaders(): { authorization: string } {
    return { authorization: `Bearer ${accessToken}` }
  }

  describe('Open Food Facts proxy (mocked)', () => {
    const originalFetch = global.fetch

    beforeEach(() => {
      global.fetch = vi.fn()
    })

    afterEach(() => {
      global.fetch = originalFetch
    })

    it('AC1: GET /nutrition/search proxies Open Food Facts and returns matches', async () => {
      vi.mocked(global.fetch).mockResolvedValue({
        ok: true,
        json: async () => ({
          hits: [
            {
              product_name: 'Chicken breast',
              nutriments: { 'energy-kcal_100g': 165, proteins_100g: 31, carbohydrates_100g: 0, fat_100g: 3.6 },
            },
          ],
        }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any)

      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/nutrition/search?q=chicken%20breast',
        headers: authHeaders(),
      })

      expect(res.statusCode).toBe(200)
      expect(res.json().data.results).toEqual([
        { name: 'Chicken breast', calories: 165, protein: 31, carbs: 0, fat: 3.6, source: 'openfoodfacts' },
      ])
    })

    it('GET /nutrition/search lists CIQUAL raw foods first (real migrated table), even with Open Food Facts down', async () => {
      vi.mocked(global.fetch).mockResolvedValue({ ok: false, status: 503 } as Response)

      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/nutrition/search?q=banane',
        headers: authHeaders(),
      })

      expect(res.statusCode).toBe(200)
      const results = res.json().data.results as Array<{ name: string; source: string; calories: number }>
      expect(results[0]).toMatchObject({ name: 'Banane, pulpe, crue', source: 'ciqual', calories: 90.5 })
      expect(results.every((r) => r.source === 'ciqual')).toBe(true)
    })

    it('AC2: GET /nutrition/barcode/:code returns BARCODE_NOT_FOUND when absent', async () => {
      vi.mocked(global.fetch).mockResolvedValue({
        ok: true,
        json: async () => ({ status: 0 }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any)

      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/nutrition/barcode/0000000000000',
        headers: authHeaders(),
      })

      expect(res.statusCode).toBe(404)
      expect(res.json().error.code).toBe('BARCODE_NOT_FOUND')
    })
  })

  describe('meal entries and daily logs', () => {
    it('AC3/AC4: creates meal entries and returns grouped totals for the date', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/v1/nutrition/entries',
        headers: authHeaders(),
        payload: {
          date: '2026-06-18',
          mealType: 'lunch',
          food: 'Chicken breast',
          calories: 165,
          protein: 31,
          carbs: 0,
          fat: 3.6,
          quantity: 150,
          unit: 'g',
        },
      })
      expect(createRes.statusCode).toBe(200)
      expect(createRes.json().data.food).toBe('Chicken breast')

      const logsRes = await app.inject({
        method: 'GET',
        url: '/api/v1/nutrition/logs?date=2026-06-18',
        headers: authHeaders(),
      })
      expect(logsRes.statusCode).toBe(200)
      const body = logsRes.json().data
      expect(body.entries).toHaveLength(1)
      expect(body.totals.calories).toBe(165)
    })

    it('AC5: deleting an entry removes it and totals recompute', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/v1/nutrition/entries',
        headers: authHeaders(),
        payload: {
          date: '2026-06-19',
          mealType: 'snack',
          food: 'Apple',
          calories: 95,
          protein: 0.5,
          carbs: 25,
          fat: 0.3,
          quantity: 1,
          unit: 'serving',
        },
      })
      const entryId = createRes.json().data.id

      const deleteRes = await app.inject({
        method: 'DELETE',
        url: `/api/v1/nutrition/entries/${entryId}`,
        headers: authHeaders(),
      })
      expect(deleteRes.statusCode).toBe(200)
      expect(deleteRes.json().data).toEqual({ deleted: true })

      const logsRes = await app.inject({
        method: 'GET',
        url: '/api/v1/nutrition/logs?date=2026-06-19',
        headers: authHeaders(),
      })
      expect(logsRes.json().data.entries).toHaveLength(0)
    })

    // Deferred-work.md, Epic 10 review: same online-first/offline-fallback
    // duplicate-create risk as notes.test.ts's idempotencyKey tests, closed
    // the same way (SyncOperation ledger reuse) — see notes.test.ts for the
    // full rationale.
    it('idempotencyKey: a repeated online create with the same key returns the same entry, not a duplicate', async () => {
      const idempotencyKey = randomUUID()
      const payload = {
        date: '2026-06-20',
        mealType: 'breakfast',
        food: 'Idempotent oatmeal',
        calories: 200,
        protein: 6,
        carbs: 30,
        fat: 4,
        quantity: 1,
        unit: 'bowl',
        idempotencyKey,
      }

      const first = await app.inject({
        method: 'POST',
        url: '/api/v1/nutrition/entries',
        headers: authHeaders(),
        payload,
      })
      const second = await app.inject({
        method: 'POST',
        url: '/api/v1/nutrition/entries',
        headers: authHeaders(),
        payload: { ...payload, food: 'Should be ignored' },
      })

      expect(second.json().data.id).toBe(first.json().data.id)
      expect(second.json().data.food).toBe('Idempotent oatmeal')

      const entries = await app.prisma.mealEntry.findMany({ where: { userId, food: 'Idempotent oatmeal' } })
      expect(entries).toHaveLength(1)
    })
  })

  it('rejects every nutrition route with TOKEN_EXPIRED when called with no Authorization header', async () => {
    const responses = await Promise.all([
      app.inject({ method: 'GET', url: '/api/v1/nutrition/search?q=chicken' }),
      app.inject({ method: 'GET', url: '/api/v1/nutrition/barcode/123' }),
      app.inject({ method: 'POST', url: '/api/v1/nutrition/entries', payload: {} }),
      app.inject({ method: 'DELETE', url: '/api/v1/nutrition/entries/some-id' }),
      app.inject({ method: 'GET', url: '/api/v1/nutrition/logs?date=2026-06-18' }),
    ])
    for (const res of responses) {
      expect(res.statusCode).toBe(401)
      expect(res.json().error.code).toBe('TOKEN_EXPIRED')
    }
  })
})
