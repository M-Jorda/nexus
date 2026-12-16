import { createHash, randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import speakeasy from 'speakeasy'
import QRCode from 'qrcode'
import { NexusError } from '../lib/nexus-error.js'
import { hashPassword, verifyPassword } from '../lib/password.js'
import { checkInvite, inviteSecret } from '../lib/invite-code.js'
import { parisDate } from '../lib/day-keys.js'
import { decryptTotpSecret, encryptTotpSecret } from '../lib/totp-crypto.js'

const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 7
const TOTP_CHALLENGE_TTL = '5m'

interface TokenPair {
  accessToken: string
  refreshToken: string
}

interface RequiresTotp {
  requiresTOTP: true
  challengeToken: string
}

function refreshHash(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function totpKey(fastify: FastifyInstance): Buffer {
  return Buffer.from(fastify.config.NEXUS_TOTP_ENCRYPTION_KEY, 'hex')
}

async function issueTokenPair(fastify: FastifyInstance, userId: string): Promise<TokenPair> {
  const accessToken = fastify.jwt.sign({ sub: userId, type: 'access' })
  // jti guarantees a unique refresh token per issuance even within the same
  // second (JWT `iat` has 1s resolution, so back-to-back rotations without
  // this would sign byte-identical tokens and defeat rotation entirely)
  const refreshToken = fastify.jwt.refresh.sign({ sub: userId, type: 'refresh', jti: randomUUID() })
  await fastify.redis.set(`refresh:${userId}`, refreshHash(refreshToken), 'EX', REFRESH_TTL_SECONDS)
  return { accessToken, refreshToken }
}

export async function login(
  fastify: FastifyInstance,
  email: string,
  password: string,
): Promise<(TokenPair & { user: { id: string; email: string } }) | RequiresTotp> {
  const user = await fastify.prisma.user.findUnique({ where: { email } })

  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new NexusError('INVALID_CREDENTIALS', 401, 'Invalid email or password')
  }

  if (user.totpEnabled) {
    const challengeToken = fastify.jwt.sign(
      { sub: user.id, type: 'totp_challenge' },
      { expiresIn: TOTP_CHALLENGE_TTL },
    )
    return { requiresTOTP: true, challengeToken }
  }

  const tokens = await issueTokenPair(fastify, user.id)
  return { ...tokens, user: { id: user.id, email: user.email } }
}

// Mel, 2026-11-04 (NEXUS Alpha) — an account created on the phone with an
// invitation code: the code first (nothing said about e-mails without one),
// one account per code, then the e-mail. The code and its end date are kept
// in the profile (`invite`, `betaEndsOn`); signed in at once.
export async function register(
  fastify: FastifyInstance,
  body: { inviteCode: string; email: string; password: string; firstName: string },
  now = new Date(),
): Promise<TokenPair & { user: { id: string; email: string } }> {
  const invite = checkInvite(inviteSecret(fastify.config), body.inviteCode, parisDate(now))
  if (!invite.ok) {
    throw invite.reason === 'expired'
      ? new NexusError('INVITE_EXPIRED', 403, 'This invitation code has expired')
      : new NexusError('INVITE_INVALID', 403, 'Invalid invitation code')
  }
  const used = await fastify.prisma.user.findFirst({
    where: { personalInfo: { path: ['invite'], equals: invite.code } },
    select: { id: true },
  })
  if (used) throw new NexusError('INVITE_USED', 409, 'This invitation code has already been used')
  if (await fastify.prisma.user.findUnique({ where: { email: body.email }, select: { id: true } })) {
    throw new NexusError('EMAIL_TAKEN', 409, 'An account already uses this e-mail')
  }
  const user = await fastify.prisma.user.create({
    data: {
      email: body.email,
      passwordHash: await hashPassword(body.password),
      personalInfo: { firstName: body.firstName, invite: invite.code, betaEndsOn: invite.endsOn },
    },
  })
  const tokens = await issueTokenPair(fastify, user.id)
  return { ...tokens, user: { id: user.id, email: user.email } }
}

export async function refresh(fastify: FastifyInstance, refreshToken: string): Promise<TokenPair> {
  let payload: { sub: string; type: 'refresh' }
  try {
    payload = fastify.jwt.refresh.verify(refreshToken)
  } catch {
    throw new NexusError('TOKEN_INVALID', 401, 'Refresh token is invalid or expired')
  }

  // Sign the new pair up front, then atomically compare-and-set in Redis
  // (Lua script, see plugins/redis.ts) so the "is this token still current"
  // check and the rotation happen as one atomic step. A plain GET-then-SET
  // here would leave a TOCTOU window: two concurrent refresh calls with the
  // same still-valid token could both pass a separate GET check before
  // either SET lands, only the last write would persist, and the other
  // caller would hold a token Redis no longer recognizes.
  const newAccessToken = fastify.jwt.sign({ sub: payload.sub, type: 'access' })
  const newRefreshToken = fastify.jwt.refresh.sign({ sub: payload.sub, type: 'refresh', jti: randomUUID() })

  const rotated = await fastify.redis.rotateRefreshToken(
    `refresh:${payload.sub}`,
    refreshHash(refreshToken),
    refreshHash(newRefreshToken),
    REFRESH_TTL_SECONDS,
  )

  if (rotated !== 1) {
    throw new NexusError('TOKEN_INVALID', 401, 'Refresh token has been revoked or already used')
  }

  return { accessToken: newAccessToken, refreshToken: newRefreshToken }
}

export async function logout(fastify: FastifyInstance, userId: string): Promise<void> {
  await fastify.redis.del(`refresh:${userId}`)
}

export async function setupTotp(
  fastify: FastifyInstance,
  userId: string,
): Promise<{ qrCodeUrl: string; secret: string }> {
  const user = await fastify.prisma.user.findUniqueOrThrow({ where: { id: userId } })

  const secret = speakeasy.generateSecret({
    length: 20,
    name: `NEXUS (${user.email})`,
    issuer: 'NEXUS',
    otpauth_url: true,
  })

  const encrypted = encryptTotpSecret(totpKey(fastify), secret.base32)
  await fastify.prisma.user.update({ where: { id: userId }, data: { totpSecret: encrypted } })

  const qrCodeUrl = await QRCode.toDataURL(secret.otpauth_url)
  return { qrCodeUrl, secret: secret.base32 }
}

export async function verifyTotp(fastify: FastifyInstance, userId: string, code: string): Promise<void> {
  const user = await fastify.prisma.user.findUnique({ where: { id: userId } })
  if (!user?.totpSecret) {
    throw new NexusError('INVALID_TOTP', 401, 'TOTP is not set up for this account')
  }

  const decryptedSecret = decryptTotpSecret(totpKey(fastify), user.totpSecret)
  const isValid = speakeasy.totp.verify({ secret: decryptedSecret, encoding: 'base32', token: code, window: 1 })
  if (!isValid) {
    throw new NexusError('INVALID_TOTP', 401, 'Invalid TOTP code')
  }

  if (!user.totpEnabled) {
    await fastify.prisma.user.update({ where: { id: userId }, data: { totpEnabled: true } })
  }
}

export async function disableTotp(fastify: FastifyInstance, userId: string): Promise<void> {
  await fastify.prisma.user.update({ where: { id: userId }, data: { totpSecret: null, totpEnabled: false } })
}

export async function verifyLoginTotp(
  fastify: FastifyInstance,
  code: string,
  challengeToken: string,
): Promise<TokenPair & { user: { id: string; email: string } }> {
  let payload: { sub: string; type: string }
  try {
    payload = fastify.jwt.verify(challengeToken)
  } catch {
    throw new NexusError('TOKEN_INVALID', 401, 'Challenge token is invalid or expired')
  }
  if (payload.type !== 'totp_challenge') {
    throw new NexusError('TOKEN_INVALID', 401, 'Challenge token is invalid or expired')
  }

  await verifyTotp(fastify, payload.sub, code)

  const user = await fastify.prisma.user.findUniqueOrThrow({ where: { id: payload.sub } })
  const tokens = await issueTokenPair(fastify, user.id)
  return { ...tokens, user: { id: user.id, email: user.email } }
}
