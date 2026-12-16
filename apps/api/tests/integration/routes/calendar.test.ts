import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

// Mel, 2026-09-27 — the calendar: rules, domains, occurrences checked by hand
// or by synced data, birthdays, the Feu deadline, absences pausing the Terre.
describe('calendar (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherId: string
  let token: string
  let otherToken: string

  async function call(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown, t = token) {
    const res = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { authorization: `Bearer ${t}` },
      ...(payload !== undefined && { payload: payload as object }),
    })
    return { status: res.statusCode, body: res.json() }
  }

  const day = (key: string) => new Date(`${key}T00:00:00Z`)
  const range = '/calendar?from=2026-09-01&to=2026-09-30'

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
    userId = (await app.prisma.user.create({ data: { email: `test-cal-${randomUUID()}@example.com`, passwordHash: 'x' } })).id
    otherId = (await app.prisma.user.create({ data: { email: `test-cal-o-${randomUUID()}@example.com`, passwordHash: 'x' } })).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
  })

  afterAll(async () => {
    for (const id of [userId, otherId]) {
      await app.prisma.eventCompletion.deleteMany({ where: scopedTo(id) })
      await app.prisma.event.deleteMany({ where: scopedTo(id) })
      await app.prisma.eventCategory.deleteMany({ where: scopedTo(id) })
      await app.prisma.person.deleteMany({ where: scopedTo(id) })
      await app.prisma.battle.deleteMany({ where: scopedTo(id) })
      await app.prisma.workoutLog.deleteMany({ where: scopedTo(id) })
      await app.prisma.exercise.deleteMany({ where: scopedTo(id) })
      await app.prisma.habitLog.deleteMany({ where: scopedTo(id) })
      await app.prisma.habit.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.deleteMany({ where: { id } })
    }
    await app.close()
  })

  let sportId: string

  it('makes a timeless event all-day and a planned workout check itself', async () => {
    const res = await call('POST', '/events', {
      title: 'Séance haut du corps',
      date: '2026-09-01',
      kind: 'workout',
      recurrence: 'weekly',
      recurrenceDays: [4, 1, 1],
    })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ allDay: true, kind: 'workout', autoRule: 'workout', recurrenceDays: [1, 4] })
    sportId = res.body.data.id
  })

  it('creates the default domains once, and never again once deleted', async () => {
    const [first, second] = await Promise.all([call('GET', '/calendar/categories'), call('GET', '/calendar/categories')])
    expect(first.body.data.map((c: { name: string }) => c.name)).toEqual(['Sport', '42 / Travail', 'Santé', 'Perso', 'Anniversaires'])
    expect(second.body.data).toHaveLength(5)

    const created = await call('POST', '/calendar/categories', { name: 'Musique', color: '#14B8A6' })
    expect(created.body.data).toMatchObject({ name: 'Musique', color: '#14B8A6', position: 5 })
    expect((await call('PATCH', `/calendar/categories/${created.body.data.id}`, { color: '#0EA5E9' })).body.data.color).toBe('#0EA5E9')
    expect((await call('POST', '/calendar/categories', { name: 'X', color: 'red' })).status).toBe(400)
    expect((await call('DELETE', `/calendar/categories/${created.body.data.id}`, undefined, otherToken)).status).toBe(404)

    // The other user deletes all of theirs: they don't come back.
    const theirs = (await call('GET', '/calendar/categories', undefined, otherToken)).body.data as Array<{ id: string }>
    for (const category of theirs) await call('DELETE', `/calendar/categories/${category.id}`, undefined, otherToken)
    expect((await call('GET', '/calendar/categories', undefined, otherToken)).body.data).toEqual([])
  })

  it('refuses a foreign domain and dates before the start', async () => {
    const theirs = await call('POST', '/calendar/categories', { name: 'À eux', color: '#000000' }, otherToken)
    expect((await call('POST', '/events', { title: 'x', date: '2026-09-02', categoryId: theirs.body.data.id })).status).toBe(404)
    expect((await call('POST', '/events', { title: 'x', date: '2026-09-02', endDate: '2026-09-01' })).status).toBe(400)
    expect(
      (await call('POST', '/events', { title: 'x', date: '2026-09-02', recurrence: 'weekly', recurrenceUntil: '2026-08-01' })).status,
    ).toBe(400)
  })

  it('returns the rules touching the range: multi-day ones begun before, recurring ones', async () => {
    const trip = await call('POST', '/events', { title: 'Malaga', date: '2026-08-28', endDate: '2026-09-03', kind: 'absence' })
    await call('POST', '/events', { title: 'Loyer', date: '2026-01-05', recurrence: 'monthly', kind: 'deadline', remindDaysBefore: 3 })
    await call('POST', '/events', { title: 'Août seul', date: '2026-08-10' })
    const titles = (await call('GET', range)).body.data.events.map((e: { title: string }) => e.title)
    expect(titles).toEqual(expect.arrayContaining(['Malaga', 'Loyer', 'Séance haut du corps']))
    expect(titles).not.toContain('Août seul')
    expect(trip.body.data).toMatchObject({ endDate: '2026-09-03', kind: 'absence' })
  })

  it('checks a workout occurrence by the session done that day, never a future one', async () => {
    const exercise = await app.prisma.exercise.create({
      data: { userId, name: 'Pompes', nameKey: `pompes-${randomUUID()}`, trackingType: 'BODYWEIGHT_REPS' },
    })
    await app.prisma.workoutLog.create({
      data: {
        userId,
        date: day('2026-09-21'),
        name: 'Haut',
        exercises: {
          create: [{ exerciseId: exercise.id, position: 0, sets: { create: [{ position: 0, reps: 20, completedAt: new Date() }] } }],
        },
      },
    })
    const { completions } = (await call('GET', range)).body.data
    expect(completions).toEqual([{ key: `${sportId}:2026-09-21`, source: 'auto' }])
  })

  it('checks and unchecks one occurrence by hand', async () => {
    expect((await call('PUT', `/calendar/completions/${sportId}/2026-09-24`)).status).toBe(200)
    // Twice is fine.
    expect((await call('PUT', `/calendar/completions/${sportId}/2026-09-24`)).status).toBe(200)
    let { completions } = (await call('GET', range)).body.data
    expect(completions).toContainEqual({ key: `${sportId}:2026-09-24`, source: 'manual' })
    expect((await call('PUT', `/calendar/completions/${sportId}/2026-09-24`, undefined, otherToken)).status).toBe(404)
    await call('DELETE', `/calendar/completions/${sportId}/2026-09-24`)
    ;({ completions } = (await call('GET', range)).body.data)
    expect(completions.some((c: { key: string }) => c.key.endsWith('2026-09-24'))).toBe(false)
  })

  it("shows people's birthdays and the Feu deadline in its range", async () => {
    await app.prisma.person.create({ data: { userId, name: 'Noah', birthday: '09-14' } })
    await app.prisma.battle.create({ data: { userId, title: 'Rendre le projet', deadline: day('2026-09-30') } })
    const data = (await call('GET', range)).body.data
    expect(data.birthdays).toEqual([expect.objectContaining({ name: 'Noah', birthday: '09-14' })])
    expect(data.battle).toMatchObject({ title: 'Rendre le projet', deadline: '2026-09-30' })
  })

  it('keeps the calendar fields of an event created offline (/sync), dropping a domain it no longer owns', async () => {
    const id = randomUUID()
    const res = await call('POST', '/sync', {
      operations: [
        {
          idempotencyKey: id,
          operationType: 'create',
          entityType: 'event',
          entityId: id,
          payload: { title: 'Natation', date: '2026-09-02', recurrence: 'weekly', recurrenceDays: [3], priority: 1, categoryId: randomUUID() },
          clientTimestamp: new Date().toISOString(),
        },
      ],
    })
    expect(res.status).toBe(200)
    expect(await app.prisma.event.findUnique({ where: { id } })).toMatchObject({
      recurrence: 'weekly',
      recurrenceDays: [3],
      priority: 1,
      allDay: true,
      categoryId: null,
    })
  })

  it('pauses the Terre streak during an absence', async () => {
    const practice = await import('../../../src/services/practice-service.js')
    const habit = await app.prisma.habit.create({
      data: { userId, name: 'Sport', icon: 'x', colour: '#000', frequency: 'daily', socle: true, createdAt: day('2026-09-01') },
    })
    // Done the 23rd and the 26th; away the 24th–25th (the 'Malaga' trip is
    // earlier; this one is its own).
    for (const key of ['2026-09-23', '2026-09-26']) {
      await app.prisma.habitLog.create({ data: { habitId: habit.id, userId, date: day(key), completed: true } })
    }
    await call('POST', '/events', { title: 'Absent', date: '2026-09-24', endDate: '2026-09-25', kind: 'absence' })
    const today = await practice.today(app, userId, new Date('2026-09-26T18:00:00Z'))
    expect(today.fullDaysStreak).toBe(2)
  })
})
