import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import speakeasy from 'speakeasy'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

const TEST_EMAIL = `test-2fa-${randomUUID()}@example.com`
const TEST_PASSWORD = 'correct-horse-battery-staple'

describe('2FA routes (integration, real Postgres + Redis)', () => {
  let app: FastifyInstance
  let userId: string

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    const { hashPassword } = await import('../../../src/lib/password.js')

    app = buildApp()
    await app.ready()

    const passwordHash = await hashPassword(TEST_PASSWORD)
    const user = await app.prisma.user.create({ data: { email: TEST_EMAIL, passwordHash } })
    userId = user.id
  })

  afterAll(async () => {
    await app.redis.del(`refresh:${userId}`)
    await app.prisma.user.delete({ where: { id: userId } })
    await app.close()
  })

  async function login(): Promise<{ statusCode: number; body: ReturnType<typeof JSON.parse> }> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: TEST_EMAIL, password: TEST_PASSWORD },
    })
    return { statusCode: res.statusCode, body: res.json() }
  }

  it('AC1: setup returns a QR code data URL and a base32 secret, and stores it encrypted', async () => {
    const loginRes = await login()
    const accessToken = loginRes.body.data.accessToken

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/setup',
      headers: { authorization: `Bearer ${accessToken}` },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.error).toBeNull()
    expect(body.data.qrCodeUrl).toMatch(/^data:image\/png;base64,/)
    expect(body.data.secret).toMatch(/^[A-Z2-7]+$/)

    const userRow = await app.prisma.user.findUniqueOrThrow({ where: { id: userId } })
    expect(userRow.totpSecret).toBeTruthy()
    expect(userRow.totpSecret).not.toContain(body.data.secret) // stored encrypted, not plaintext
    expect(userRow.totpEnabled).toBe(false) // not enabled until first successful verify
  })

  it('AC3: verify with an incorrect code returns INVALID_TOTP and does not enable 2FA', async () => {
    const loginRes = await login()
    const accessToken = loginRes.body.data.accessToken

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/verify',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { code: '000000' },
    })

    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('INVALID_TOTP')

    const userRow = await app.prisma.user.findUniqueOrThrow({ where: { id: userId } })
    expect(userRow.totpEnabled).toBe(false)
  })

  it('AC2 + AC4 + AC5: full lifecycle — enable, login now requires TOTP, complete login via challenge token, disable, login no longer requires TOTP', async () => {
    // Enable: verify with a code generated from the secret set up in the first test
    const userBeforeEnable = await app.prisma.user.findUniqueOrThrow({ where: { id: userId } })
    const { decryptTotpSecret } = await import('../../../src/lib/totp-crypto.js')
    const key = Buffer.from(app.config.NEXUS_TOTP_ENCRYPTION_KEY, 'hex')
    const plainSecret = decryptTotpSecret(key, userBeforeEnable.totpSecret!)

    const loginRes = await login()
    const setupAccessToken = loginRes.body.data.accessToken
    const validCode = speakeasy.totp({ secret: plainSecret, encoding: 'base32' })

    const enableRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/verify',
      headers: { authorization: `Bearer ${setupAccessToken}` },
      payload: { code: validCode },
    })
    expect(enableRes.statusCode).toBe(200)
    expect(enableRes.json()).toEqual({ data: { enabled: true }, error: null })

    const userAfterEnable = await app.prisma.user.findUniqueOrThrow({ where: { id: userId } })
    expect(userAfterEnable.totpEnabled).toBe(true)

    // AC4: login with password alone now requires TOTP — no tokens issued yet
    const loginWithTotpRes = await login()
    expect(loginWithTotpRes.statusCode).toBe(200)
    expect(loginWithTotpRes.body.data.requiresTOTP).toBe(true)
    expect(loginWithTotpRes.body.data.challengeToken).toBeTruthy()
    expect(loginWithTotpRes.body.data.accessToken).toBeUndefined()

    // Complete login via /2fa/verify with the challenge token + a fresh valid code
    const completionCode = speakeasy.totp({ secret: plainSecret, encoding: 'base32' })
    const completeRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/verify',
      payload: { code: completionCode, challengeToken: loginWithTotpRes.body.data.challengeToken },
    })
    expect(completeRes.statusCode).toBe(200)
    const completeBody = completeRes.json()
    expect(completeBody.data.accessToken).toBeTruthy()
    expect(completeBody.data.user).toEqual({ id: userId, email: TEST_EMAIL })
    // Security fix: web (no X-Client-Type header) must never receive the raw
    // refreshToken in the body, even on this login-completion branch.
    expect(completeBody.data.refreshToken).toBeUndefined()
    const refreshCookie = completeRes.cookies.find((c) => c.name === 'nexus_refresh_token')
    expect(refreshCookie).toBeDefined()

    // AC5: disable 2FA
    const disableRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/disable',
      headers: { authorization: `Bearer ${completeBody.data.accessToken}` },
    })
    expect(disableRes.statusCode).toBe(200)
    expect(disableRes.json()).toEqual({ data: { enabled: false }, error: null })

    const userAfterDisable = await app.prisma.user.findUniqueOrThrow({ where: { id: userId } })
    expect(userAfterDisable.totpEnabled).toBe(false)
    expect(userAfterDisable.totpSecret).toBeNull()

    // Login no longer requires TOTP
    const finalLoginRes = await login()
    expect(finalLoginRes.body.data.requiresTOTP).toBeUndefined()
    expect(finalLoginRes.body.data.accessToken).toBeTruthy()
  })

  it('security fix (Story 1.5 + code review): mobile login-completion via 2FA receives refreshToken in the body', async () => {
    // Re-enable TOTP (the earlier lifecycle test disabled it at the end).
    const setupLoginRes = await login()
    const setupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/setup',
      headers: { authorization: `Bearer ${setupLoginRes.body.data.accessToken}` },
    })
    // setupTotp returns the plaintext base32 secret directly — no need to
    // decrypt it back out of the DB.
    const secretFromSetup = setupRes.json().data.secret
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/verify',
      headers: { authorization: `Bearer ${setupLoginRes.body.data.accessToken}` },
      payload: { code: speakeasy.totp({ secret: secretFromSetup, encoding: 'base32' }) },
    })

    const loginWithTotpRes = await login()
    expect(loginWithTotpRes.body.data.requiresTOTP).toBe(true)

    const completeRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/verify',
      headers: { 'x-client-type': 'mobile' },
      payload: {
        code: speakeasy.totp({ secret: secretFromSetup, encoding: 'base32' }),
        challengeToken: loginWithTotpRes.body.data.challengeToken,
      },
    })
    expect(completeRes.statusCode).toBe(200)
    expect(completeRes.json().data.refreshToken).toBeTruthy()

    // Clean up: disable TOTP so it doesn't affect any other test in this file.
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/disable',
      headers: { authorization: `Bearer ${completeRes.json().data.accessToken}` },
    })
  })

  it('AC4: a challenge token with the wrong type claim is rejected by /2fa/verify', async () => {
    const forgedToken = app.jwt.sign({ sub: userId, type: 'access' })
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/verify',
      payload: { code: '123456', challengeToken: forgedToken },
    })
    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('TOKEN_INVALID')
  })
})
