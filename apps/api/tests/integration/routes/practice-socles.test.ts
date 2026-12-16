import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

// Mel, 2026-09-27 — La Terre: required socles make the full day, secondary
// ones are added, moved and removed from the app.
describe('practice socles (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherId: string
  let token: string
  let otherToken: string
  let practice: typeof import('../../../src/services/practice-service.js')

  async function call(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown, t = token) {
    const res = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { authorization: `Bearer ${t}` },
      ...(payload !== undefined && { payload: payload as object }),
    })
    return { status: res.statusCode, body: res.json() }
  }

  const NOW = new Date('2026-09-26T18:00:00Z') // 20:00 Paris
  const TODAY = new Date('2026-09-26T00:00:00Z')

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    practice = await import('../../../src/services/practice-service.js')
    app = buildApp()
    await app.ready()
    userId = (
      await app.prisma.user.create({ data: { email: `test-socles-${randomUUID()}@example.com`, passwordHash: 'x' } })
    ).id
    otherId = (
      await app.prisma.user.create({ data: { email: `test-socles-o-${randomUUID()}@example.com`, passwordHash: 'x' } })
    ).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
  })

  afterAll(async () => {
    for (const id of [userId, otherId]) {
      await app.prisma.habitLog.deleteMany({ where: scopedTo(id) })
      await app.prisma.habit.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.deleteMany({ where: { id } })
    }
    await app.close()
  })

  let workId: string
  let chessId: string

  it('adds a required and a secondary socle; required ones come first', async () => {
    const chess = await call('POST', '/practice/socles', { name: 'Échecs', required: false })
    const work = await call('POST', '/practice/socles', { name: 'Études ou travail', required: true })
    expect(chess.status).toBe(200)
    chessId = chess.body.data.habitId
    workId = work.body.data.habitId

    const today = await practice.today(app, userId, NOW)
    expect(today.socles.map((s) => [s.name, s.required])).toEqual([
      ['Études ou travail', true],
      ['Échecs', false],
    ])
  })

  it('makes a full day of the required socles alone', async () => {
    await app.prisma.habitLog.create({ data: { habitId: workId, userId, date: TODAY, completed: true } })
    const today = await practice.today(app, userId, NOW)
    expect(today.fullDaysStreak).toBe(1)
  })

  it('moves a socle between secondary and required', async () => {
    expect((await call('PATCH', `/practice/socles/${chessId}`, { required: true })).status).toBe(200)
    // Échecs not done today: the day is no longer complete.
    expect((await practice.today(app, userId, NOW)).fullDaysStreak).toBe(0)
    expect((await call('PATCH', `/practice/socles/${chessId}`, { name: 'Notions d’échecs', required: false })).status).toBe(200)
    const today = await practice.today(app, userId, NOW)
    expect(today.socles.find((s) => s.habitId === chessId)).toMatchObject({ name: 'Notions d’échecs', required: false })
    expect(today.fullDaysStreak).toBe(1)
  })

  it('never chases a secondary socle with the Eau reminder', async () => {
    await app.prisma.habit.updateMany({
      where: { id: { in: [workId, chessId] } },
      data: { createdAt: new Date('2026-09-01T00:00:00Z') },
    })
    const today = await practice.today(app, userId, NOW)
    // Neither was done the last two days; only the required one struggles.
    expect(today.socles.find((s) => s.habitId === workId)!.struggling).toBe(true)
    expect(today.socles.find((s) => s.habitId === chessId)!.struggling).toBe(false)
  })

  it("turns an existing habit of the same name into the socle instead of a duplicate", async () => {
    const habit = await app.prisma.habit.create({
      data: { userId, name: 'Crochet', icon: 'x', colour: '#000', frequency: 'daily' },
    })
    const added = await call('POST', '/practice/socles', { name: 'crochet', required: false })
    expect(added.body.data.habitId).toBe(habit.id)
    expect(await app.prisma.habit.findUnique({ where: { id: habit.id } })).toMatchObject({
      socle: true,
      socleRequired: false,
    })
  })

  it('removes a socle by archiving it (its history stays)', async () => {
    expect((await call('DELETE', `/practice/socles/${chessId}`)).status).toBe(200)
    const today = await practice.today(app, userId, NOW)
    expect(today.socles.some((s) => s.habitId === chessId)).toBe(false)
    expect(await app.prisma.habit.findUnique({ where: { id: chessId } })).toMatchObject({ archived: true })
  })

  it("refuses another user's socle, an empty update and a malformed id", async () => {
    expect((await call('PATCH', `/practice/socles/${workId}`, { required: false }, otherToken)).status).toBe(404)
    expect((await call('DELETE', `/practice/socles/${workId}`, undefined, otherToken)).status).toBe(404)
    expect((await call('PATCH', `/practice/socles/${workId}`, {})).status).toBe(400)
    expect((await call('DELETE', '/practice/socles/not-a-uuid')).status).toBe(400)
    expect((await call('POST', '/practice/socles', { name: '  ', required: true })).status).toBe(400)
  })
})
