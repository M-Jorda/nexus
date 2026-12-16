import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

const TEST_EMAIL = `test-events-${randomUUID()}@example.com`
const OTHER_EMAIL = `test-events-other-${randomUUID()}@example.com`
const TEST_PASSWORD = 'correct-horse-battery-staple'

describe('events routes (integration, real Postgres)', () => {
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
    await app.prisma.event.deleteMany({ where: { userId: { in: [userId, otherUserId] } } })
    await app.redis.del(`refresh:${userId}`)
    await app.redis.del(`refresh:${otherUserId}`)
    await app.prisma.user.delete({ where: { id: userId } })
    await app.prisma.user.delete({ where: { id: otherUserId } })
    await app.close()
  })

  function authHeaders(token: string = accessToken): { authorization: string } {
    return { authorization: `Bearer ${token}` }
  }

  async function createEvent(token: string = accessToken, overrides: Record<string, unknown> = {}): Promise<{ id: string }> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/events',
      headers: authHeaders(token),
      payload: { title: 'Dentist', date: '2026-06-18', ...overrides },
    })
    return res.json().data
  }

  it('AC1: creates an event with all fields stored', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/events',
      headers: authHeaders(),
      payload: { title: 'Dentist', date: '2026-06-18', startTime: '14:30', endTime: '15:00', description: 'Checkup' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.error).toBeNull()
    expect(body.data.title).toBe('Dentist')
    expect(body.data.startTime).toBe('14:30')
  })

  it('AC2: GET /events?from&to returns only events within range for the caller', async () => {
    await createEvent(accessToken, { title: 'In range', date: '2026-06-15' })
    await createEvent(accessToken, { title: 'Out of range', date: '2026-08-01' })

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/events?from=2026-06-01&to=2026-06-30',
      headers: authHeaders(),
    })

    expect(res.statusCode).toBe(200)
    const titles = res.json().data.map((e: { title: string }) => e.title)
    expect(titles).toContain('In range')
    expect(titles).not.toContain('Out of range')
  })

  it('AC3: all-day and timed events are distinguishable by the allDay field', async () => {
    const timed = await createEvent(accessToken, { title: 'Meeting', startTime: '09:00', endTime: '10:00' });
    const allDayRes = await app.inject({
      method: 'POST',
      url: '/api/v1/events',
      headers: authHeaders(),
      payload: { title: 'Holiday', date: '2026-06-20', allDay: true },
    })

    const timedRes = await app.inject({ method: 'GET', url: `/api/v1/events/${timed.id}`, headers: authHeaders() })
    expect(timedRes.json().data.allDay).toBe(false)
    expect(allDayRes.json().data.allDay).toBe(true)
  })

  it('AC4: PUT updates the event and returns the new values', async () => {
    const event = await createEvent()
    const res = await app.inject({
      method: 'PUT',
      url: `/api/v1/events/${event.id}`,
      headers: authHeaders(),
      payload: { title: 'Renamed' },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json().data.title).toBe('Renamed')
  })

  it('AC5: DELETE removes the event from subsequent responses', async () => {
    const event = await createEvent();
    const deleteRes = await app.inject({ method: 'DELETE', url: `/api/v1/events/${event.id}`, headers: authHeaders() })
    expect(deleteRes.statusCode).toBe(200)
    expect(deleteRes.json().data).toEqual({ deleted: true })

    const getRes = await app.inject({ method: 'GET', url: `/api/v1/events/${event.id}`, headers: authHeaders() })
    expect(getRes.statusCode).toBe(404)
  })

  it('rejects every events route with TOKEN_EXPIRED when called with no Authorization header', async () => {
    const responses = await Promise.all([
      app.inject({ method: 'POST', url: '/api/v1/events', payload: { title: 'x', date: '2026-06-18' } }),
      app.inject({ method: 'GET', url: '/api/v1/events?from=2026-06-01&to=2026-06-30' }),
      app.inject({ method: 'GET', url: '/api/v1/events/some-id' }),
      app.inject({ method: 'PUT', url: '/api/v1/events/some-id', payload: {} }),
      app.inject({ method: 'DELETE', url: '/api/v1/events/some-id' }),
    ])
    for (const res of responses) {
      expect(res.statusCode).toBe(401)
      expect(res.json().error.code).toBe('TOKEN_EXPIRED')
    }
  })

  it('GET/PUT/DELETE on another user event id returns EVENT_NOT_FOUND', async () => {
    const otherEvent = await createEvent(otherAccessToken)

    const getRes = await app.inject({ method: 'GET', url: `/api/v1/events/${otherEvent.id}`, headers: authHeaders() })
    expect(getRes.statusCode).toBe(404)
    expect(getRes.json().error.code).toBe('EVENT_NOT_FOUND')

    const putRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/events/${otherEvent.id}`,
      headers: authHeaders(),
      payload: { title: 'Hijacked' },
    })
    expect(putRes.statusCode).toBe(404)
    expect(putRes.json().error.code).toBe('EVENT_NOT_FOUND')

    const deleteRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/events/${otherEvent.id}`,
      headers: authHeaders(),
    })
    expect(deleteRes.statusCode).toBe(404)
    expect(deleteRes.json().error.code).toBe('EVENT_NOT_FOUND')
  })

  // Deferred-work.md, Epic 10 review: same online-first/offline-fallback
  // duplicate-create risk as notes.test.ts's idempotencyKey tests, closed
  // the same way (SyncOperation ledger reuse) — see notes.test.ts for the
  // full rationale.
  it('idempotencyKey: a repeated online create with the same key returns the same event, not a duplicate', async () => {
    const idempotencyKey = randomUUID()
    const payload = { title: 'Idempotent event', date: '2026-08-05', idempotencyKey }

    const first = await app.inject({ method: 'POST', url: '/api/v1/events', headers: authHeaders(), payload })
    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/events',
      headers: authHeaders(),
      payload: { ...payload, title: 'Should be ignored' },
    })

    expect(second.json().data.id).toBe(first.json().data.id)
    expect(second.json().data.title).toBe('Idempotent event')

    const events = await app.prisma.event.findMany({ where: { userId, title: 'Idempotent event' } })
    expect(events).toHaveLength(1)
  })
})
