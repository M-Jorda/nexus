import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

const TEST_EMAIL = `test-habits-${randomUUID()}@example.com`
const OTHER_EMAIL = `test-habits-other-${randomUUID()}@example.com`
const TEST_PASSWORD = 'correct-horse-battery-staple'

describe('habits routes (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherUserId: string
  let accessToken: string
  let otherAccessToken: string

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    const { hashPassword } = await import('../../../src/lib/password.js')

    app = buildApp()
    await app.ready()

    const passwordHash = await hashPassword(TEST_PASSWORD)
    const user = await app.prisma.user.create({ data: { email: TEST_EMAIL, passwordHash } })
    userId = user.id
    const otherUser = await app.prisma.user.create({ data: { email: OTHER_EMAIL, passwordHash } })
    otherUserId = otherUser.id

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: TEST_EMAIL, password: TEST_PASSWORD },
    })
    accessToken = loginRes.json().data.accessToken

    const otherLoginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: OTHER_EMAIL, password: TEST_PASSWORD },
    })
    otherAccessToken = otherLoginRes.json().data.accessToken
  })

  afterAll(async () => {
    await app.prisma.habitLog.deleteMany({ where: { userId: { in: [userId, otherUserId] } } })
    await app.prisma.habit.deleteMany({ where: { userId: { in: [userId, otherUserId] } } })
    await app.redis.del(`refresh:${userId}`)
    await app.redis.del(`refresh:${otherUserId}`)
    await app.prisma.user.delete({ where: { id: userId } })
    await app.prisma.user.delete({ where: { id: otherUserId } })
    await app.close()
  })

  function authHeaders(token: string = accessToken): { authorization: string } {
    return { authorization: `Bearer ${token}` }
  }

  async function createHabit(token: string = accessToken): Promise<{ id: string }> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/habits',
      headers: authHeaders(token),
      payload: { name: 'Drink water', icon: '💧', colour: '#4F7FFA', frequency: 'daily' },
    })
    return res.json().data
  }

  it('AC1: creates a habit with streak 0', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/habits',
      headers: authHeaders(),
      payload: { name: 'Drink water', icon: '💧', colour: '#4F7FFA', frequency: 'daily' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.error).toBeNull()
    expect(body.data.name).toBe('Drink water')
    expect(body.data.streak).toBe(0)
    expect(body.data.archived).toBe(false)
  })

  it('AC2: logging 5 consecutive completed days sets streak to 5', async () => {
    const habit = await createHabit()

    let last
    for (const date of ['2026-06-14', '2026-06-15', '2026-06-16', '2026-06-17', '2026-06-18']) {
      last = await app.inject({
        method: 'POST',
        url: `/api/v1/habits/${habit.id}/log`,
        headers: authHeaders(),
        payload: { completed: true, date },
      })
    }

    expect(last?.statusCode).toBe(200)
    expect(last?.json().data.streak).toBe(5)
  })

  it('AC3: a skipped day resets the streak to 0', async () => {
    const habit = await createHabit()
    await app.inject({
      method: 'POST',
      url: `/api/v1/habits/${habit.id}/log`,
      headers: authHeaders(),
      payload: { completed: true, date: '2026-06-17' },
    })
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/habits/${habit.id}/log`,
      headers: authHeaders(),
      payload: { completed: false, date: '2026-06-18' },
    })

    expect(res.json().data.streak).toBe(0)
  })

  it('AC4: archiving a habit removes it from the active list, keeping its logs', async () => {
    const habit = await createHabit()
    await app.inject({
      method: 'POST',
      url: `/api/v1/habits/${habit.id}/log`,
      headers: authHeaders(),
      // Relative, not a fixed date: GET /logs only returns the last 90 days
      // (habit-service.ts HEATMAP_WINDOW_DAYS), so a hard-coded day expires.
      payload: { completed: true, date: new Date().toISOString().slice(0, 10) },
    })

    const archiveRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/habits/${habit.id}`,
      headers: authHeaders(),
      payload: { archived: true },
    })
    expect(archiveRes.statusCode).toBe(200)
    expect(archiveRes.json().data.archived).toBe(true)

    const listRes = await app.inject({ method: 'GET', url: '/api/v1/habits', headers: authHeaders() })
    const ids = listRes.json().data.map((h: { id: string }) => h.id)
    expect(ids).not.toContain(habit.id)

    const logsRes = await app.inject({
      method: 'GET',
      url: `/api/v1/habits/${habit.id}/logs`,
      headers: authHeaders(),
    })
    expect(logsRes.json().data.length).toBeGreaterThan(0)
  })

  it('AC5: lists only active habits for the caller, with current streak', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/habits', headers: authHeaders() })

    expect(res.statusCode).toBe(200)
    const habits = res.json().data
    expect(habits.every((h: { userId: string }) => h.userId === userId)).toBe(true)
    expect(habits.every((h: { archived: boolean }) => h.archived === false)).toBe(true)
  })

  it('rejects every habits route with TOKEN_EXPIRED when called with no Authorization header', async () => {
    const responses = await Promise.all([
      app.inject({ method: 'POST', url: '/api/v1/habits', payload: { name: 'x' } }),
      app.inject({ method: 'GET', url: '/api/v1/habits' }),
      app.inject({ method: 'GET', url: '/api/v1/habits/some-id' }),
      app.inject({ method: 'PUT', url: '/api/v1/habits/some-id', payload: { name: 'x' } }),
      app.inject({ method: 'POST', url: '/api/v1/habits/some-id/log', payload: { completed: true, date: '2026-06-18' } }),
      app.inject({ method: 'GET', url: '/api/v1/habits/some-id/logs' }),
    ])
    for (const res of responses) {
      expect(res.statusCode).toBe(401)
      expect(res.json().error.code).toBe('TOKEN_EXPIRED')
    }
  })

  it('GET/PUT/log on another user habit id returns HABIT_NOT_FOUND', async () => {
    const otherHabit = await createHabit(otherAccessToken)

    const getRes = await app.inject({
      method: 'GET',
      url: `/api/v1/habits/${otherHabit.id}`,
      headers: authHeaders(),
    })
    expect(getRes.statusCode).toBe(404)
    expect(getRes.json().error.code).toBe('HABIT_NOT_FOUND')

    const putRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/habits/${otherHabit.id}`,
      headers: authHeaders(),
      payload: { archived: true },
    })
    expect(putRes.statusCode).toBe(404)
    expect(putRes.json().error.code).toBe('HABIT_NOT_FOUND')

    const logRes = await app.inject({
      method: 'POST',
      url: `/api/v1/habits/${otherHabit.id}/log`,
      headers: authHeaders(),
      payload: { completed: true, date: '2026-06-18' },
    })
    expect(logRes.statusCode).toBe(404)
    expect(logRes.json().error.code).toBe('HABIT_NOT_FOUND')
  })

  // Deferred-work.md, Epic 10 review: same online-first/offline-fallback
  // duplicate-create risk as notes.test.ts's idempotencyKey tests. A
  // HabitLog's identity is (habitId, date) — already naturally idempotent
  // for a same-value replay — but the ledger check still guards against a
  // stale offline replay silently overwriting a newer online value with an
  // older `completed` state after an ambiguous timeout. See notes.test.ts
  // for the full SyncOperation-ledger-reuse rationale.
  it('idempotencyKey: a repeated log call with the same key does not re-apply the (now stale) payload', async () => {
    const habit = await createHabit()
    const idempotencyKey = randomUUID()

    const first = await app.inject({
      method: 'POST',
      url: `/api/v1/habits/${habit.id}/log`,
      headers: authHeaders(),
      payload: { completed: true, date: '2026-06-21', idempotencyKey },
    })
    expect(first.statusCode).toBe(200)

    // Same key, opposite value — simulates a stale offline replay of a call
    // that (unbeknownst to the client) already succeeded online.
    const replay = await app.inject({
      method: 'POST',
      url: `/api/v1/habits/${habit.id}/log`,
      headers: authHeaders(),
      payload: { completed: false, date: '2026-06-21', idempotencyKey },
    })
    expect(replay.statusCode).toBe(200)

    const log = await app.prisma.habitLog.findUnique({
      where: { habitId_date: { habitId: habit.id, date: new Date('2026-06-21T00:00:00.000Z') } },
    })
    expect(log?.completed).toBe(true)

    const logsForDay = await app.prisma.habitLog.count({
      where: { habitId: habit.id, date: new Date('2026-06-21T00:00:00.000Z') },
    })
    expect(logsForDay).toBe(1)
  })
})
