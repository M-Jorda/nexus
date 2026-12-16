import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

const TEST_EMAIL = `test-auth-${randomUUID()}@example.com`
const TEST_PASSWORD = 'correct-horse-battery-staple'

describe('auth routes (integration, real Postgres + Redis)', () => {
  let app: FastifyInstance
  let userId: string

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    const { hashPassword } = await import('../../../src/lib/password.js')

    app = buildApp()

    // Minimal protected test route — verifies AC 4 & 6 without pulling business
    // routes from a later epic into this story's scope. Registered as a plugin
    // so avvio resolves `instance.authenticate` (decorated by auth.ts, which
    // hasn't run yet at this point — plugins execute lazily during `.ready()`)
    // before this callback fires.
    app.register(async (instance) => {
      instance.get('/test-protected', { preHandler: [instance.authenticate] }, async (req) => {
        return { sub: req.user.sub }
      })
    })

    await app.ready()

    const passwordHash = await hashPassword(TEST_PASSWORD)
    const user = await app.prisma.user.create({
      data: { email: TEST_EMAIL, passwordHash },
    })
    userId = user.id
  })

  afterAll(async () => {
    await app.redis.del(`refresh:${userId}`)
    await app.prisma.user.delete({ where: { id: userId } })
    await app.close()
  })

  function extractCookie(res: { cookies: Array<{ name: string; value: string }> }): string {
    const cookie = res.cookies.find((c) => c.name === 'nexus_refresh_token')
    if (!cookie) throw new Error('nexus_refresh_token cookie not set')
    return cookie.value
  }

  it('AC1: logs in with valid credentials, returns access token + user, sets httpOnly refresh cookie', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: TEST_EMAIL, password: TEST_PASSWORD },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.error).toBeNull()
    expect(body.data.accessToken).toBeTruthy()
    expect(body.data.user).toEqual({ id: userId, email: TEST_EMAIL })

    const cookie = res.cookies.find((c) => c.name === 'nexus_refresh_token')
    expect(cookie).toBeDefined()
    expect(cookie?.httpOnly).toBe(true)
  })

  it('security fix: a web client (no X-Client-Type header) never receives the raw refreshToken in the body, on login or refresh', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: TEST_EMAIL, password: TEST_PASSWORD },
    })
    expect(loginRes.json().data.refreshToken).toBeUndefined()
    const cookie = extractCookie(loginRes)

    const refreshRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { nexus_refresh_token: cookie },
    })
    expect(refreshRes.json().data.refreshToken).toBeUndefined()
  })

  it('AC2: rejects login with wrong password', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: TEST_EMAIL, password: 'wrong-password' },
    })

    expect(res.statusCode).toBe(401)
    expect(res.json()).toEqual({
      data: null,
      error: { code: 'INVALID_CREDENTIALS', message: expect.any(String), statusCode: 401 },
    })
  })

  it('AC3 + AC5: refresh rotates the token; reuse of the old token after rotation is rejected; logout revokes it entirely', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: TEST_EMAIL, password: TEST_PASSWORD },
    })
    const oldRefreshCookie = extractCookie(loginRes)

    const refreshRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { nexus_refresh_token: oldRefreshCookie },
    })
    expect(refreshRes.statusCode).toBe(200)
    const refreshBody = refreshRes.json()
    expect(refreshBody.data.accessToken).toBeTruthy()
    const newRefreshCookie = extractCookie(refreshRes)

    // AC3: old refresh token must now be rejected (rotated)
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { nexus_refresh_token: oldRefreshCookie },
    })
    expect(reuseRes.statusCode).toBe(401)
    expect(reuseRes.json().error.code).toBe('TOKEN_INVALID')

    // AC5: logout using the access token from the rotated refresh, then the
    // rotated refresh token must also be rejected afterwards
    const accessToken = refreshBody.data.accessToken
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { authorization: `Bearer ${accessToken}` },
    })
    expect(logoutRes.statusCode).toBe(200)
    expect(logoutRes.json()).toEqual({ data: { loggedOut: true }, error: null })

    const afterLogoutRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { nexus_refresh_token: newRefreshCookie },
    })
    expect(afterLogoutRes.statusCode).toBe(401)
    expect(afterLogoutRes.json().error.code).toBe('TOKEN_INVALID')
  })

  it('AC3: refresh with no cookie at all returns TOKEN_INVALID', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh' })
    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('TOKEN_INVALID')
  })

  it('Story 1.5 (mobile): login response includes refreshToken in the JSON body when X-Client-Type: mobile is sent', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'x-client-type': 'mobile' },
      payload: { email: TEST_EMAIL, password: TEST_PASSWORD },
    })
    expect(res.json().data.refreshToken).toBeTruthy()
  })

  it('Story 1.5 (mobile): refresh via body.refreshToken (no cookie) succeeds and rotates', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'x-client-type': 'mobile' },
      payload: { email: TEST_EMAIL, password: TEST_PASSWORD },
    })
    const mobileRefreshToken = loginRes.json().data.refreshToken

    const refreshRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { 'x-client-type': 'mobile' },
      payload: { refreshToken: mobileRefreshToken },
    })
    expect(refreshRes.statusCode).toBe(200)
    const refreshBody = refreshRes.json()
    expect(refreshBody.data.accessToken).toBeTruthy()
    expect(refreshBody.data.refreshToken).toBeTruthy()
    expect(refreshBody.data.refreshToken).not.toBe(mobileRefreshToken)

    // Reuse of the old body-based token after rotation must be rejected,
    // matching the cookie path's rotation behavior already tested above.
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { 'x-client-type': 'mobile' },
      payload: { refreshToken: mobileRefreshToken },
    })
    expect(reuseRes.statusCode).toBe(401)
    expect(reuseRes.json().error.code).toBe('TOKEN_INVALID')
  })

  it('concurrency fix: two simultaneous refresh calls with the same token — exactly one succeeds', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: TEST_EMAIL, password: TEST_PASSWORD },
    })
    const cookie = extractCookie(loginRes)

    const [first, second] = await Promise.all([
      app.inject({ method: 'POST', url: '/api/v1/auth/refresh', cookies: { nexus_refresh_token: cookie } }),
      app.inject({ method: 'POST', url: '/api/v1/auth/refresh', cookies: { nexus_refresh_token: cookie } }),
    ])
    const statusCodes = [first.statusCode, second.statusCode].sort()
    expect(statusCodes).toEqual([200, 401])
  })

  it('AC6: authenticate preHandler exposes req.user.sub as the logged-in user UUID', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: TEST_EMAIL, password: TEST_PASSWORD },
    })
    const { accessToken } = loginRes.json().data

    const res = await app.inject({
      method: 'GET',
      url: '/test-protected',
      headers: { authorization: `Bearer ${accessToken}` },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ sub: userId })
  })

  it('AC4: missing access token on a protected route returns TOKEN_EXPIRED', async () => {
    const res = await app.inject({ method: 'GET', url: '/test-protected' })
    expect(res.statusCode).toBe(401)
    expect(res.json()).toEqual({
      data: null,
      error: { code: 'TOKEN_EXPIRED', statusCode: 401, message: expect.any(String) },
    })
  })

  it('AC4: invalid access token on a protected route returns TOKEN_EXPIRED', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/test-protected',
      headers: { authorization: 'Bearer not-a-real-token' },
    })
    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('TOKEN_EXPIRED')
  })

  it('security regression (Story 1.3): a TOTP challenge token must not be usable as an access token', async () => {
    // Signed with the same secret/namespace as a real access token, but with
    // type: 'totp_challenge' — must be rejected by `authenticate`, not accepted.
    const challengeToken = app.jwt.sign({ sub: userId, type: 'totp_challenge' })

    const res = await app.inject({
      method: 'GET',
      url: '/test-protected',
      headers: { authorization: `Bearer ${challengeToken}` },
    })
    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('TOKEN_EXPIRED')
  })
})
