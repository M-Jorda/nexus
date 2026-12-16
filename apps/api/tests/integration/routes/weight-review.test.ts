import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { addDays } from '@nexus/types'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

const generateJson = vi.fn()
vi.mock('../../../src/services/ai/llm-chat-service.js', () => ({
  generateJson,
  generateChatCompletion: vi.fn(),
}))

// Mel, 2026-10-04 — the Sunday review, on the real test Postgres, Gemini mocked.
describe('weight review (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherId: string
  let token: string
  let otherToken: string
  const SUNDAY = '2026-10-04'

  async function call(method: 'GET' | 'POST', url: string, payload?: object, t = token) {
    const res = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { authorization: `Bearer ${t}` },
      ...(payload ? { payload } : {}),
    })
    return { status: res.statusCode, body: res.json() }
  }

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
    const make = async (label: string) =>
      (
        await app.prisma.user.create({
          data: {
            email: `test-review-${label}-${randomUUID()}@example.com`,
            passwordHash: 'x',
            personalInfo: { heightCm: 180, sex: 'Homme', dateOfBirth: '1990-06-15', bmrKcal: 1750 },
          },
        })
      ).id
    userId = await make('a')
    otherId = await make('b')
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
    // Six weeks and a bit: 1800 kcal a day, the scale losing 0.5 kg a week —
    // faster than the calories say against a ~2000 kcal expenditure.
    const first = addDays(SUNDAY, -44)
    for (let i = 0; i <= 47; i += 1) {
      const date = new Date(`${addDays(first, i)}T00:00:00Z`)
      await app.prisma.mealEntry.create({
        data: {
          userId,
          date,
          mealType: 'lunch',
          food: 'x',
          calories: 1800,
          protein: 0,
          carbs: 0,
          fat: 0,
          quantity: 1,
          unit: 'g',
        },
      })
      if (i % 2 === 0) {
        await app.prisma.weightLog.create({ data: { userId, date, weightKg: 80 - (0.5 / 7) * i } })
      }
    }
  })

  beforeEach(() => generateJson.mockReset())

  afterAll(async () => {
    for (const id of [userId, otherId]) {
      await app.prisma.weightReview.deleteMany({ where: scopedTo(id) })
      await app.prisma.mealEntry.deleteMany({ where: scopedTo(id) })
      await app.prisma.weightLog.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.delete({ where: { id } })
    }
    await app.close()
  })

  it('makes the week’s review once, proposes a metabolism, and records the decision', async () => {
    generateJson.mockResolvedValue({
      summary: 'Tu perds plus vite que prévu : ton métabolisme est sans doute plus haut.',
    })
    const first = await call('POST', '/energy/weight-review', { today: '2026-10-06' })
    expect(first.status).toBe(200)
    const review = first.body.data
    expect(review).toMatchObject({ weekEnd: SUNDAY, finding: 'metabolism', decision: null })
    expect(review.weeks).toHaveLength(6)
    expect(review.proposal).toMatchObject({ kind: 'bmr', fromKcal: 1750 })
    expect(review.proposal.toKcal).toBeGreaterThan(1750)
    expect(review.summary).toMatch(/métabolisme/)

    // The same week again: kept, the AI not asked twice.
    const again = await call('POST', '/energy/weight-review', { today: SUNDAY })
    expect(again.body.data.id).toBe(review.id)
    expect(generateJson).toHaveBeenCalledTimes(1)

    const decided = await call('POST', `/energy/weight-review/${review.id}/decision`, {
      decision: 'applied',
    })
    expect(decided.body.data.decision).toBe('applied')
    expect((await call('GET', '/energy/weight-review')).body.data[0].decision).toBe('applied')

    // Someone else's: neither listed nor decidable.
    expect(
      (await call('GET', '/energy/weight-review', undefined, otherToken)).body.data,
    ).toHaveLength(0)
    expect(
      (
        await call(
          'POST',
          `/energy/weight-review/${review.id}/decision`,
          { decision: 'dismissed' },
          otherToken,
        )
      ).status,
    ).toBe(404)
  })

  it('still writes the review in plain words when the AI fails', async () => {
    generateJson.mockRejectedValueOnce(new Error('503'))
    const res = await call('POST', '/energy/weight-review', { today: '2026-10-11' })
    expect(res.status).toBe(200)
    expect(res.body.data.weekEnd).toBe('2026-10-11')
    expect(res.body.data.summary.length).toBeGreaterThan(20)
    expect(generateJson).toHaveBeenCalledTimes(1)
  })
})
