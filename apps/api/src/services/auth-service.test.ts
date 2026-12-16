import { describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import speakeasy from 'speakeasy'
import { NexusError } from '../lib/nexus-error.js'
import { hashPassword } from '../lib/password.js'
import { encryptTotpSecret } from '../lib/totp-crypto.js'
import * as authService from './auth-service.js'

const USER_ID = '11111111-1111-4111-8111-111111111111'
const EMAIL = 'mel@example.com'
const TOTP_KEY_HEX = '27234b1bd4b1427f347621dcd5eb8fa4c67580a249a343f7c3fee8df663bfd29'
const TOTP_KEY = Buffer.from(TOTP_KEY_HEX, 'hex')

interface FakeUser {
  id: string
  email: string
  passwordHash: string
  totpSecret: string | null
  totpEnabled: boolean
}

function makeFakeFastify(overrides: {
  storedPasswordHash?: string
  redisStoredHash?: string | null
  totpSecret?: string | null
  totpEnabled?: boolean
} = {}): FastifyInstance {
  const redisStore = new Map<string, string>()
  if (overrides.redisStoredHash !== undefined && overrides.redisStoredHash !== null) {
    redisStore.set(`refresh:${USER_ID}`, overrides.redisStoredHash)
  }

  const user: FakeUser | null = overrides.storedPasswordHash
    ? {
        id: USER_ID,
        email: EMAIL,
        passwordHash: overrides.storedPasswordHash,
        totpSecret: overrides.totpSecret ?? null,
        totpEnabled: overrides.totpEnabled ?? false,
      }
    : null

  return {
    config: { NEXUS_TOTP_ENCRYPTION_KEY: TOTP_KEY_HEX },
    prisma: {
      user: {
        findUnique: vi.fn(async () => (user ? { ...user } : null)),
        findUniqueOrThrow: vi.fn(async () => {
          if (!user) throw new Error('not found')
          return { ...user }
        }),
        update: vi.fn(async ({ data }: { data: Partial<FakeUser> }) => {
          if (!user) throw new Error('no user to update')
          Object.assign(user, data)
          return { ...user }
        }),
      },
    },
    redis: {
      set: vi.fn(async (key: string, value: string) => {
        redisStore.set(key, value)
        return 'OK'
      }),
      get: vi.fn(async (key: string) => redisStore.get(key) ?? null),
      del: vi.fn(async (key: string) => {
        const existed = redisStore.has(key)
        redisStore.delete(key)
        return existed ? 1 : 0
      }),
      // Mirrors the real Lua script's atomic compare-and-set semantics
      // (plugins/redis.ts) for unit-testing refresh() without a real Redis.
      rotateRefreshToken: vi.fn(async (key: string, oldHash: string, newHash: string) => {
        if (redisStore.get(key) !== oldHash) return 0
        redisStore.set(key, newHash)
        return 1
      }),
    },
    jwt: {
      sign: vi.fn((payload: object, options?: object) => `access.${JSON.stringify({ ...payload, ...options })}`),
      verify: vi.fn((token: string) => {
        if (!token.startsWith('access.')) throw new Error('invalid token')
        return JSON.parse(token.replace('access.', ''))
      }),
      refresh: {
        sign: vi.fn((payload: object) => `refresh.${JSON.stringify(payload)}`),
        verify: vi.fn((token: string) => {
          if (!token.startsWith('refresh.')) throw new Error('invalid token')
          return JSON.parse(token.replace('refresh.', ''))
        }),
      },
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any
}

describe('auth-service', () => {
  describe('login', () => {
    it('returns tokens and user info for valid credentials (no 2FA)', async () => {
      const hash = await hashPassword('correct-password')
      const fastify = makeFakeFastify({ storedPasswordHash: hash })

      const result = await authService.login(fastify, EMAIL, 'correct-password')

      expect(result).toMatchObject({ user: { id: USER_ID, email: EMAIL } })
      if ('accessToken' in result) {
        expect(result.accessToken).toBeTruthy()
        expect(result.refreshToken).toBeTruthy()
      } else {
        throw new Error('expected direct token issuance, got requiresTOTP')
      }
      expect(fastify.redis.set).toHaveBeenCalledWith(
        `refresh:${USER_ID}`,
        expect.any(String),
        'EX',
        60 * 60 * 24 * 7,
      )
    })

    it('returns requiresTOTP + challengeToken instead of tokens when 2FA is enabled', async () => {
      const hash = await hashPassword('correct-password')
      const fastify = makeFakeFastify({ storedPasswordHash: hash, totpEnabled: true, totpSecret: 'irrelevant-here' })

      const result = await authService.login(fastify, EMAIL, 'correct-password')

      expect(result).toMatchObject({ requiresTOTP: true })
      if ('requiresTOTP' in result) {
        expect(result.challengeToken).toBeTruthy()
      } else {
        throw new Error('expected requiresTOTP, got direct token issuance')
      }
      expect(fastify.redis.set).not.toHaveBeenCalled()
    })

    it('throws INVALID_CREDENTIALS when the user does not exist', async () => {
      const fastify = makeFakeFastify({})
      await expect(authService.login(fastify, 'nobody@example.com', 'whatever')).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS',
        statusCode: 401,
      })
    })

    it('throws INVALID_CREDENTIALS when the password is wrong', async () => {
      const hash = await hashPassword('correct-password')
      const fastify = makeFakeFastify({ storedPasswordHash: hash })
      await expect(authService.login(fastify, EMAIL, 'wrong-password')).rejects.toBeInstanceOf(NexusError)
      await expect(authService.login(fastify, EMAIL, 'wrong-password')).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS',
        statusCode: 401,
      })
    })
  })

  describe('refresh', () => {
    it('rotates the refresh token and issues a new access token when the hash matches', async () => {
      const currentToken = `refresh.${JSON.stringify({ sub: USER_ID, type: 'refresh' })}`
      const { createHash } = await import('node:crypto')
      const currentHash = createHash('sha256').update(currentToken).digest('hex')
      const fastify = makeFakeFastify({ redisStoredHash: currentHash })

      const result = await authService.refresh(fastify, currentToken)

      expect(result.accessToken).toBeTruthy()
      expect(result.refreshToken).toBeTruthy()
      const newHash = createHash('sha256').update(result.refreshToken).digest('hex')
      expect(fastify.redis.rotateRefreshToken).toHaveBeenCalledWith(
        `refresh:${USER_ID}`,
        currentHash,
        newHash,
        60 * 60 * 24 * 7,
      )
    })

    it('throws TOKEN_INVALID when two concurrent refreshes race for the same token (only one wins)', async () => {
      const currentToken = `refresh.${JSON.stringify({ sub: USER_ID, type: 'refresh' })}`
      const { createHash } = await import('node:crypto')
      const currentHash = createHash('sha256').update(currentToken).digest('hex')
      const fastify = makeFakeFastify({ redisStoredHash: currentHash })

      const [first, second] = await Promise.allSettled([
        authService.refresh(fastify, currentToken),
        authService.refresh(fastify, currentToken),
      ])

      const outcomes = [first, second]
      const fulfilled = outcomes.filter((o) => o.status === 'fulfilled')
      const rejected = outcomes.filter((o) => o.status === 'rejected')
      expect(fulfilled).toHaveLength(1)
      expect(rejected).toHaveLength(1)
      expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
        code: 'TOKEN_INVALID',
        statusCode: 401,
      })
    })

    it('throws TOKEN_INVALID when no refresh token is stored for the user', async () => {
      const fastify = makeFakeFastify({ redisStoredHash: null })
      const token = `refresh.${JSON.stringify({ sub: USER_ID, type: 'refresh' })}`
      await expect(authService.refresh(fastify, token)).rejects.toMatchObject({
        code: 'TOKEN_INVALID',
        statusCode: 401,
      })
    })

    it('throws TOKEN_INVALID when the stored hash does not match (already rotated/reused)', async () => {
      const fastify = makeFakeFastify({ redisStoredHash: 'some-other-hash' })
      const token = `refresh.${JSON.stringify({ sub: USER_ID, type: 'refresh' })}`
      await expect(authService.refresh(fastify, token)).rejects.toMatchObject({
        code: 'TOKEN_INVALID',
        statusCode: 401,
      })
    })

    it('throws TOKEN_INVALID when the refresh JWT itself fails verification', async () => {
      const fastify = makeFakeFastify({})
      await expect(authService.refresh(fastify, 'not-a-valid-token')).rejects.toMatchObject({
        code: 'TOKEN_INVALID',
        statusCode: 401,
      })
    })
  })

  describe('logout', () => {
    it('deletes the stored refresh token', async () => {
      const fastify = makeFakeFastify({ redisStoredHash: 'some-hash' })
      await authService.logout(fastify, USER_ID)
      expect(fastify.redis.del).toHaveBeenCalledWith(`refresh:${USER_ID}`)
      expect(await fastify.redis.get(`refresh:${USER_ID}`)).toBeNull()
    })
  })

  describe('setupTotp', () => {
    it('generates a secret, encrypts and stores it, and returns a QR code data URL + plaintext secret', async () => {
      const hash = await hashPassword('correct-password')
      const fastify = makeFakeFastify({ storedPasswordHash: hash })

      const result = await authService.setupTotp(fastify, USER_ID)

      expect(result.secret).toMatch(/^[A-Z2-7]+$/) // base32
      expect(result.qrCodeUrl).toMatch(/^data:image\/png;base64,/)
      expect(fastify.prisma.user.update).toHaveBeenCalledWith({
        where: { id: USER_ID },
        data: { totpSecret: expect.any(String) },
      })
    })
  })

  describe('verifyTotp', () => {
    it('enables 2FA on first successful verification', async () => {
      const hash = await hashPassword('correct-password')
      const secret = speakeasy.generateSecret({ length: 20 })
      const encrypted = encryptTotpSecret(TOTP_KEY, secret.base32)
      const fastify = makeFakeFastify({ storedPasswordHash: hash, totpSecret: encrypted, totpEnabled: false })

      const code = speakeasy.totp({ secret: secret.base32, encoding: 'base32' })
      await authService.verifyTotp(fastify, USER_ID, code)

      expect(fastify.prisma.user.update).toHaveBeenCalledWith({
        where: { id: USER_ID },
        data: { totpEnabled: true },
      })
    })

    it('throws INVALID_TOTP for a wrong code', async () => {
      const hash = await hashPassword('correct-password')
      const secret = speakeasy.generateSecret({ length: 20 })
      const encrypted = encryptTotpSecret(TOTP_KEY, secret.base32)
      const fastify = makeFakeFastify({ storedPasswordHash: hash, totpSecret: encrypted })

      await expect(authService.verifyTotp(fastify, USER_ID, '000000')).rejects.toMatchObject({
        code: 'INVALID_TOTP',
        statusCode: 401,
      })
    })

    it('throws INVALID_TOTP when no TOTP secret is set up', async () => {
      const hash = await hashPassword('correct-password')
      const fastify = makeFakeFastify({ storedPasswordHash: hash })
      await expect(authService.verifyTotp(fastify, USER_ID, '123456')).rejects.toMatchObject({
        code: 'INVALID_TOTP',
        statusCode: 401,
      })
    })
  })

  describe('disableTotp', () => {
    it('clears the TOTP secret and disables 2FA', async () => {
      const hash = await hashPassword('correct-password')
      const fastify = makeFakeFastify({ storedPasswordHash: hash, totpSecret: 'encrypted', totpEnabled: true })
      await authService.disableTotp(fastify, USER_ID)
      expect(fastify.prisma.user.update).toHaveBeenCalledWith({
        where: { id: USER_ID },
        data: { totpSecret: null, totpEnabled: false },
      })
    })
  })

  describe('verifyLoginTotp', () => {
    it('issues real tokens when the challenge token and code are both valid', async () => {
      const hash = await hashPassword('correct-password')
      const secret = speakeasy.generateSecret({ length: 20 })
      const encrypted = encryptTotpSecret(TOTP_KEY, secret.base32)
      const fastify = makeFakeFastify({ storedPasswordHash: hash, totpSecret: encrypted, totpEnabled: true })

      const challengeToken = `access.${JSON.stringify({ sub: USER_ID, type: 'totp_challenge' })}`
      const code = speakeasy.totp({ secret: secret.base32, encoding: 'base32' })

      const result = await authService.verifyLoginTotp(fastify, code, challengeToken)

      expect(result.user).toEqual({ id: USER_ID, email: EMAIL })
      expect(result.accessToken).toBeTruthy()
      expect(result.refreshToken).toBeTruthy()
    })

    it('throws TOKEN_INVALID when the challenge token has the wrong type claim', async () => {
      const fastify = makeFakeFastify({})
      const wrongTypeToken = `access.${JSON.stringify({ sub: USER_ID, type: 'access' })}`
      await expect(authService.verifyLoginTotp(fastify, '123456', wrongTypeToken)).rejects.toMatchObject({
        code: 'TOKEN_INVALID',
        statusCode: 401,
      })
    })

    it('throws TOKEN_INVALID when the challenge token fails verification', async () => {
      const fastify = makeFakeFastify({})
      await expect(authService.verifyLoginTotp(fastify, '123456', 'not-a-real-token')).rejects.toMatchObject({
        code: 'TOKEN_INVALID',
        statusCode: 401,
      })
    })

    it('throws INVALID_TOTP when the challenge token is valid but the code is wrong', async () => {
      const hash = await hashPassword('correct-password')
      const secret = speakeasy.generateSecret({ length: 20 })
      const encrypted = encryptTotpSecret(TOTP_KEY, secret.base32)
      const fastify = makeFakeFastify({ storedPasswordHash: hash, totpSecret: encrypted, totpEnabled: true })
      const challengeToken = `access.${JSON.stringify({ sub: USER_ID, type: 'totp_challenge' })}`

      await expect(authService.verifyLoginTotp(fastify, '000000', challengeToken)).rejects.toMatchObject({
        code: 'INVALID_TOTP',
        statusCode: 401,
      })
    })
  })
})
