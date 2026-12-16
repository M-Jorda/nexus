import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { makeInvite, inviteSecret } from '../../../src/lib/invite-code.js'
import { addDays, parisDate } from '../../../src/lib/day-keys.js'

loadRealEnv()

// Mel, 2026-11-04 (NEXUS Alpha) — « Créer un compte » with an invitation code.
describe('creating an account with an invitation code (integration, real Postgres)', () => {
  let app: FastifyInstance
  const created: string[] = []
  const tag = randomUUID().slice(0, 8)
  const email = (who: string) => `test-register-${tag}-${who}@example.com`
  const code = (name: string, days = 30) =>
    makeInvite(inviteSecret(app.config), name, addDays(parisDate(new Date()), days))
  let ip = 0
  // Each from its own address: the route allows 5 a minute per address.
  const register = (body: Record<string, unknown>) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { 'x-client-type': 'mobile' },
      payload: body,
      remoteAddress: `10.9.8.${(ip += 1)}`,
    })

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
  })

  afterAll(async () => {
    if (created.length > 0) await app.prisma.user.deleteMany({ where: { id: { in: created } } })
    await app.close()
  })

  it('creates the account, signs it in, and keeps the code and end date in its profile', async () => {
    const invite = code(`Zoe${tag.replace(/\d/g, '')}`)
    const res = await register({
      inviteCode: invite.toLowerCase(),
      email: email('a'),
      password: 'un mot de passe long',
      firstName: 'Zoé',
    })
    expect(res.statusCode).toBe(201)
    const data = res.json().data
    created.push(data.user.id)
    expect(data.accessToken).toEqual(expect.any(String))
    expect(data.refreshToken).toEqual(expect.any(String))
    const user = await app.prisma.user.findUniqueOrThrow({ where: { id: data.user.id } })
    expect(user.personalInfo).toEqual({
      firstName: 'Zoé',
      invite,
      betaEndsOn: addDays(parisDate(new Date()), 30),
    })

    // Its token reads its own (empty) data.
    const meals = await app.inject({
      method: 'GET',
      url: '/api/v1/weight/logs',
      headers: { authorization: `Bearer ${data.accessToken}` },
    })
    expect(meals.statusCode).toBe(200)
    expect(meals.json().data).toEqual([])

    // One account per code.
    const again = await register({
      inviteCode: invite,
      email: email('b'),
      password: 'un mot de passe long',
      firstName: 'Zoé',
    })
    expect(again.statusCode).toBe(409)
    expect(again.json().error.code).toBe('INVITE_USED')
  })

  it('refuses a wrong or expired code before saying anything about the e-mail', async () => {
    const wrong = await register({
      inviteCode: 'ALEX-20991231-ABCDEFGH',
      email: email('a'),
      password: 'un mot de passe long',
      firstName: 'Alex',
    })
    expect(wrong.statusCode).toBe(403)
    expect(wrong.json().error.code).toBe('INVITE_INVALID')
    const expired = makeInvite(inviteSecret(app.config), 'Alex', '2020-01-01')
    const old = await register({
      inviteCode: expired,
      email: email('c'),
      password: 'un mot de passe long',
      firstName: 'Alex',
    })
    expect(old.json().error.code).toBe('INVITE_EXPIRED')
  })

  it('refuses an e-mail already used, a short password and an odd first name', async () => {
    const taken = await register({
      inviteCode: code(`Sam${tag.replace(/\d/g, '')}`),
      email: email('a'),
      password: 'un mot de passe long',
      firstName: 'Sam',
    })
    expect(taken.statusCode).toBe(409)
    expect(taken.json().error.code).toBe('EMAIL_TAKEN')
    const short = await register({
      inviteCode: code('Lou'),
      email: email('d'),
      password: 'court',
      firstName: 'Lou',
    })
    expect(short.statusCode).toBe(400)
    const odd = await register({
      inviteCode: code('Lou'),
      email: email('d'),
      password: 'un mot de passe long',
      firstName: '<script>',
    })
    expect(odd.statusCode).toBe(400)
  })
})
