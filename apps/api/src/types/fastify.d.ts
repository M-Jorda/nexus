import type { PrismaClient } from '@prisma/client'
import type { Redis } from 'ioredis'
import type { Driver } from 'neo4j-driver'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { Env } from '../config/env.js'

declare module 'fastify' {
  interface FastifyInstance {
    config: Env
    prisma: PrismaClient
    redis: Redis
    neo4j: Driver
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>
  }
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    // 'audio': a link to one of Savoir's audios (routes/audio), never a login.
    payload: {
      sub: string
      type: 'access' | 'refresh' | 'totp_challenge' | 'audio'
      jti?: string
      path?: string
    }
  }
  interface JWT {
    refresh: JWT
  }
}

declare module 'ioredis' {
  // The type parameter must mirror ioredis' own declaration for the
  // interface merge to apply, even though this augmentation doesn't use it.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface RedisCommander<Context> {
    // Custom Lua command defined in plugins/redis.ts — atomic compare-and-set
    // for refresh-token rotation. Returns 1 on success, 0 if the stored hash
    // didn't match (already rotated/revoked).
    rotateRefreshToken(
      key: string,
      oldHash: string,
      newHash: string,
      ttlSeconds: number | string,
    ): Promise<number>
  }
}
