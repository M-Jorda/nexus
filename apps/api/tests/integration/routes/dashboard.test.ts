import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

const TEST_EMAIL = `test-dashboard-${randomUUID()}@example.com`
const TEST_PASSWORD = 'correct-horse-battery-staple'

function todayDateKey(): string {
  return new Date().toISOString().slice(0, 10)
}

describe('dashboard routes (integration, real Postgres)', () => {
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
    await app.prisma.workoutLog.deleteMany({ where: scopedTo(userId) })
    await app.prisma.exercise.deleteMany({ where: scopedTo(userId) })
    await app.prisma.event.deleteMany({ where: scopedTo(userId) })
    await app.prisma.habitLog.deleteMany({ where: scopedTo(userId) })
    await app.prisma.habit.deleteMany({ where: scopedTo(userId) })
    await app.prisma.note.deleteMany({ where: scopedTo(userId) })
    await app.prisma.mealEntry.deleteMany({ where: scopedTo(userId) })
    await app.redis.del(`refresh:${userId}`)
    await app.prisma.user.delete({ where: { id: userId } })
    await app.close()
  })

  function authHeaders(): { authorization: string } {
    return { authorization: `Bearer ${accessToken}` }
  }

  it('AC1: aggregates habits, events, notes, nutrition, and streaks in one response', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/habits',
      headers: authHeaders(),
      payload: { name: 'Meditate', icon: '🧘', colour: '#4F7FFA', frequency: 'daily' },
    })
    await app.inject({
      method: 'POST',
      url: '/api/v1/events',
      headers: authHeaders(),
      payload: { title: 'Standup', date: todayDateKey() },
    })
    await app.inject({
      method: 'POST',
      url: '/api/v1/notes',
      headers: authHeaders(),
      payload: { content: 'Dashboard test note' },
    })

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/summary',
      headers: authHeaders(),
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.error).toBeNull()
    expect(body.data.habits.totalToday).toBeGreaterThanOrEqual(1)
    expect(body.data.events.today.some((e: { title: string }) => e.title === 'Standup')).toBe(true)
    expect(
      body.data.notes.recent.some((n: { content: string }) => n.content === 'Dashboard test note'),
    ).toBe(true)
    expect(body.data.nutrition).toEqual(
      expect.objectContaining({ totalCalories: expect.any(Number), macros: expect.any(Object) }),
    )
    expect(Array.isArray(body.data.streaks.active)).toBe(true)
  })

  it('12.2 AC4: lists a session with completed sets on the requested date, not a planned-only one', async () => {
    // A date no other test in this file writes to — the assertion is exact.
    const date = '2026-01-15'
    const res0 = await app.inject({
      method: 'GET',
      url: '/api/v1/exercises',
      headers: authHeaders(),
    })
    const exercises = res0.json().data as Array<{ id: string; name: string }>
    const byName = (name: string): string => {
      const found = exercises.find((e) => e.name === name)
      if (!found) throw new Error(`${name} missing from seeded catalog`)
      return found.id
    }

    async function session(name: string, completedAt: string | null): Promise<string> {
      const created = await app.inject({
        method: 'POST',
        url: '/api/v1/workouts',
        headers: authHeaders(),
        payload: { date, name },
      })
      expect(created.statusCode).toBe(200)
      const workout = created.json().data
      const put = await app.inject({
        method: 'PUT',
        url: `/api/v1/workouts/${workout.id}`,
        headers: authHeaders(),
        payload: {
          exercises: [
            {
              exerciseId: byName('Squat'),
              sets: [
                { reps: 5, weightKg: 100, completedAt },
                { reps: 5, weightKg: 100 },
              ],
            },
            {
              exerciseId: byName('Développé couché'),
              sets: [{ reps: 8, weightKg: 80, completedAt }],
            },
            // Pre-filled but skipped: must not count as an exercise done.
            { exerciseId: byName('Dips'), sets: [{ reps: 10 }] },
          ],
        },
      })
      expect(put.statusCode).toBe(200)
      return workout.id
    }
    const done = await session('Done', '2026-01-15T10:00:00.000Z')
    await session('Planned only', null)

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/dashboard/summary?date=${date}`,
      headers: authHeaders(),
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data.workouts.today).toEqual([
      { id: done, name: 'Done', exerciseCount: 2, completedSetCount: 2 },
    ])
  })

  it('AC2: the response completes without error under normal load', async () => {
    // A tight ms bound here would be a flaky-CI timing assertion, not a real
    // test of parallelism — Story 8.1's "<2s" is a manual/perf-testing
    // target (see nutrition-service's OFF_TIMEOUT_MS for the same reasoning:
    // this repo's timeouts/bounds are generous safety nets, not hard
    // enforcement of NFR performance numbers). A generous ceiling here only
    // guards against a genuine hang, not against normal CI/host jitter.
    const start = Date.now()
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/summary',
      headers: authHeaders(),
    })
    const elapsedMs = Date.now() - start

    expect(res.statusCode).toBe(200)
    expect(elapsedMs).toBeLessThan(10_000)
  })

  it('rejects the dashboard route with TOKEN_EXPIRED when called with no Authorization header', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/dashboard/summary' })
    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('TOKEN_EXPIRED')
  })
})
