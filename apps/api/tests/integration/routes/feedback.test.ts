import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { firstUserId } from '../../../src/lib/day-keys.js'

loadRealEnv()

// Mel, 2026-11-05 — « fais les tickets sur le serveur ».
describe('« Bug et retour » tickets (integration, real Postgres)', () => {
  let app: FastifyInstance
  const users: string[] = []
  const tickets: string[] = []
  let ip = 0
  const send = (payload: Record<string, unknown>, token?: string) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/feedback',
      payload,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      remoteAddress: `10.6.5.${(ip += 1)}`,
    })
  const list = (token: string) =>
    app.inject({
      method: 'GET',
      url: '/api/v1/feedback',
      headers: { authorization: `Bearer ${token}` },
    })
  const token = (sub: string) => app.jwt.sign({ sub, type: 'access' })

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
  })

  afterAll(async () => {
    await app.prisma.feedback.deleteMany({ where: { id: { in: tickets } } })
    await app.prisma.user.deleteMany({ where: { id: { in: users } } })
    await app.close()
  })

  it('keeps a ticket sent logged out or signed in, shows them to the owner only', async () => {
    // The owner: the oldest account (one made if the test database has none).
    let owner = await firstUserId(app.prisma)
    if (!owner) {
      owner = (
        await app.prisma.user.create({
          data: { email: `test-owner-${randomUUID()}@example.com`, passwordHash: 'x' },
        })
      ).id
      users.push(owner)
    }
    const tester = await app.prisma.user.create({
      data: {
        email: `test-feedback-${randomUUID()}@example.com`,
        passwordHash: 'x',
        personalInfo: { firstName: 'Alex' },
      },
    })
    users.push(tester.id)

    const anonymous = await send({ kind: 'idea', message: '  Une idée  ', info: null })
    expect(anonymous.statusCode).toBe(201)
    tickets.push(anonymous.json().data.id)
    const signed = await send(
      { kind: 'bug', message: 'Ça plante', info: 'NEXUS 1.0.0 (alpha) · fr' },
      token(tester.id),
    )
    expect(signed.statusCode).toBe(201)
    tickets.push(signed.json().data.id)
    expect((await send({ kind: 'bug', message: '   ' })).statusCode).toBe(400)
    // An expired token: refused, so the phone refreshes it and sends again.
    expect((await send({ kind: 'bug', message: 'x' }, 'not-a-token')).statusCode).toBe(401)

    expect((await list(token(tester.id))).statusCode).toBe(403)
    const mine = await list(token(owner))
    expect(mine.statusCode).toBe(200)
    const byId = new Map(
      (mine.json().data as { id: string }[]).map((ticket) => [ticket.id, ticket]),
    )
    expect(byId.get(tickets[0]!)).toMatchObject({
      kind: 'idea',
      message: 'Une idée',
      info: null,
      email: null,
      readAt: null,
    })
    expect(byId.get(tickets[1]!)).toMatchObject({
      kind: 'bug',
      email: tester.email,
      firstName: 'Alex',
      info: 'NEXUS 1.0.0 (alpha) · fr',
    })

    const read = await app.inject({
      method: 'POST',
      url: '/api/v1/feedback/read',
      headers: { authorization: `Bearer ${token(owner)}` },
    })
    expect(read.statusCode).toBe(200)
    expect(await app.prisma.feedback.count({ where: { id: { in: tickets }, readAt: null } })).toBe(
      0,
    )

    // Gone with its account (RGPD).
    await app.prisma.user.delete({ where: { id: tester.id } })
    expect(await app.prisma.feedback.count({ where: { id: tickets[1]! } })).toBe(0)
  })
})
