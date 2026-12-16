import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

// Mel, 2026-09-26 — the Nutrition week strip, the Accueil steps week and the
// steps goal.
describe('week views (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherId: string
  let token: string
  let otherToken: string

  async function call(method: 'GET' | 'PUT', url: string, payload?: object, t = token) {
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
    userId = (
      await app.prisma.user.create({
        data: { email: `test-week-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    otherId = (
      await app.prisma.user.create({
        data: { email: `test-week-o-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
  })

  afterAll(async () => {
    for (const id of [userId, otherId]) {
      await app.prisma.mealEntry.deleteMany({ where: scopedTo(id) })
      await app.prisma.dailyActivity.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.delete({ where: { id } })
    }
    await app.close()
  })

  it('sums every day of a week, empty days at zero', async () => {
    const entry = (date: string, calories: number, protein: number) => ({
      userId,
      date: new Date(`${date}T00:00:00Z`),
      mealType: 'lunch',
      food: 'x',
      calories,
      protein,
      carbs: 10,
      fat: 5,
      quantity: 100,
      unit: 'g',
    })
    await app.prisma.mealEntry.createMany({
      data: [
        entry('2026-09-21', 600.4, 30),
        entry('2026-09-21', 700, 40),
        entry('2026-09-23', 1800, 120),
      ],
    })
    const week = (await call('GET', '/nutrition/summary?from=2026-09-21&to=2026-09-27')).body.data
    expect(week).toHaveLength(7)
    expect(week[0]).toEqual({ date: '2026-09-21', calories: 1300, protein: 70, carbs: 20, fat: 10 })
    expect(week[1]).toEqual({ date: '2026-09-22', calories: 0, protein: 0, carbs: 0, fat: 0 })
    expect(week[2].calories).toBe(1800)
    expect(
      (await call('GET', '/nutrition/summary?from=2026-09-21&to=2026-09-27', undefined, otherToken))
        .body.data[0].calories,
    ).toBe(0)
    expect((await call('GET', '/nutrition/summary?from=2026-01-01&to=2026-09-27')).status).toBe(400)
  })

  it('returns the activity of a given week and keeps a steps goal', async () => {
    await app.prisma.dailyActivity.createMany({
      data: [
        { userId, date: new Date('2026-09-14T00:00:00Z'), steps: 4000 },
        { userId, date: new Date('2026-09-21T00:00:00Z'), steps: 8000 },
        { userId, date: new Date('2026-09-27T00:00:00Z'), steps: 12000 },
        { userId, date: new Date('2026-09-28T00:00:00Z'), steps: 1000 },
      ],
    })
    const rows = (await call('GET', '/activity/daily?from=2026-09-21&to=2026-09-27')).body.data
    expect(rows.map((r: { date: string; steps: number }) => [r.date, r.steps])).toEqual([
      ['2026-09-27', 12000],
      ['2026-09-21', 8000],
    ])

    expect((await call('PUT', '/users/me/personal-info', { stepsGoal: 9000 })).status).toBe(200)
    await call('PUT', '/users/me/personal-info', { targetWeightKg: 75 })
    const me = (await call('GET', '/users/me')).body.data
    expect(me.personalInfo).toMatchObject({ stepsGoal: 9000, targetWeightKg: 75 })
    expect((await call('PUT', '/users/me/personal-info', { stepsGoal: 12 })).status).toBe(400)

    const goals = [
      { weightKg: 78, date: '2026-11-30' },
      { weightKg: 75, date: '2027-02-28' },
    ]
    const put = await call('PUT', '/users/me/personal-info', {
      bmrKcal: 1750,
      dailyDeficitKcal: 450,
      weightGoals: goals,
    })
    expect(put.status).toBe(200)
    expect((await call('GET', '/users/me')).body.data.personalInfo).toMatchObject({
      bmrKcal: 1750,
      dailyDeficitKcal: 450,
      weightGoals: goals,
      stepsGoal: 9000,
    })
    expect((await call('PUT', '/users/me/personal-info', { bmrKcal: 90 })).status).toBe(400)
  })
})
