import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

// Story 18.2 — revision before interviews / corrections, and "à revoir".
describe('revision and review routes (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherToken: string
  let token: string
  let otherId: string

  async function call(method: 'GET' | 'POST' | 'PUT', url: string, payload?: object, t = token) {
    const res = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { authorization: `Bearer ${t}` },
      ...(payload ? { payload } : {}),
    })
    return { status: res.statusCode, body: res.json() }
  }
  // Relative to the real "today" (the service uses the current date).
  const inDays = (n: number) => {
    const d = new Date()
    d.setUTCDate(d.getUTCDate() + n)
    return new Date(`${d.toISOString().slice(0, 10)}T00:00:00Z`)
  }

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
    userId = (
      await app.prisma.user.create({
        data: { email: `test-rev-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    otherId = (
      await app.prisma.user.create({
        data: { email: `test-rev-o-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
  })

  afterAll(async () => {
    for (const id of [userId, otherId]) {
      await app.prisma.card.deleteMany({ where: scopedTo(id) })
      await app.prisma.jobApplication.deleteMany({ where: scopedTo(id) })
      await app.prisma.task.deleteMany({ where: scopedTo(id) })
      await app.prisma.event.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.delete({ where: { id } })
    }
    await app.close()
  })

  it('lists upcoming interviews and corrections with what to revise', async () => {
    const acme = await app.prisma.jobApplication.create({ data: { userId, company: 'Acme' } })
    const globex = await app.prisma.jobApplication.create({ data: { userId, company: 'Globex' } })
    const card = (data: object) =>
      app.prisma.card.create({ data: { userId, kind: 'notion', title: 't', body: 'b', ...data } })
    await card({ title: 'Notion Globex', applicationId: globex.id })
    await card({ title: 'Notion Acme', applicationId: acme.id })
    await card({ title: 'Blocage école', kind: 'stumble', context: 'school' })
    await card({ title: 'Notion école', context: 'school' })
    await card({ title: 'Hors sujet' })

    const interview = await app.prisma.event.create({
      data: { userId, title: 'Entretien Acme', date: inDays(1), startTime: '10:00' },
    })
    const correction = await app.prisma.event.create({
      data: { userId, title: 'Correction piscine', date: inDays(3) },
    })
    await app.prisma.event.create({ data: { userId, title: 'Entretien voiture', date: inDays(2) } })
    await app.prisma.event.create({ data: { userId, title: 'Entretien loin', date: inDays(30) } })

    const upcoming = (await call('GET', '/revision/upcoming')).body.data
    expect(
      upcoming.map((e: { title: string; kind: string; itemCount: number }) => [
        e.title,
        e.kind,
        e.itemCount,
      ]),
    ).toEqual([
      ['Entretien Acme', 'interview', 2],
      ['Correction piscine', 'correction', 2],
    ])

    const forInterview = (await call('GET', `/revision/${interview.id}`)).body.data
    expect(forInterview.items.map((c: { title: string }) => c.title)).toEqual([
      'Notion Acme',
      'Notion Globex',
    ])
    const forCorrection = (await call('GET', `/revision/${correction.id}`)).body.data
    expect(forCorrection.items.map((c: { title: string }) => c.title)).toEqual([
      'Blocage école',
      'Notion école',
    ])

    // Mel says it isn't a correction: it leaves the list.
    expect((await call('PUT', `/revision/${correction.id}/kind`, { kind: null })).status).toBe(200)
    expect(
      (await call('GET', '/revision/upcoming')).body.data.map((e: { title: string }) => e.title),
    ).toEqual(['Entretien Acme'])
    expect((await call('GET', `/revision/${correction.id}`)).status).toBe(404)

    expect((await call('GET', `/revision/${interview.id}`, undefined, otherToken)).status).toBe(404)
    expect(
      (await call('PUT', `/revision/${interview.id}/kind`, { kind: null }, otherToken)).status,
    ).toBe(404)
    expect((await call('GET', '/revision/upcoming', undefined, otherToken)).body.data).toEqual([])
  })

  it('"à revoir": due tasks and the card reviewed longest ago', async () => {
    await app.prisma.task.createMany({
      data: [
        { userId, title: 'En retard', dueDate: inDays(-2) },
        { userId, title: "Aujourd'hui", dueDate: inDays(0) },
        { userId, title: 'Demain', dueDate: inDays(1) },
        { userId, title: 'Faite', dueDate: inDays(-1), doneAt: new Date() },
      ],
    })
    const review = (await call('GET', '/review')).body.data
    expect(review.tasks.map((t: { title: string }) => t.title)).toEqual([
      'En retard',
      "Aujourd'hui",
    ])
    const first = review.card
    expect(first).not.toBeNull()

    expect((await call('POST', `/cards/${first.id}/reviewed`)).status).toBe(200)
    expect((await call('GET', '/review')).body.data.card.id).not.toBe(first.id)
    expect((await call('POST', `/cards/${first.id}/reviewed`, undefined, otherToken)).status).toBe(
      404,
    )
  })
})
