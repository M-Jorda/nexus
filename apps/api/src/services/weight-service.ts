import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import type { WeightLog as PrismaWeightLog } from '@prisma/client'
import type { WeightLog } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import type { LogWeightInput, UpdateWeightLogInput } from '../schemas/weight-schema.js'
import { createIdempotently } from './idempotency.js'

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function parseDateKey(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`)
}

function toApiWeightLog(log: PrismaWeightLog): WeightLog {
  return {
    ...log,
    date: toDateKey(log.date),
    createdAt: log.createdAt.toISOString(),
  }
}

// Append-only — same create pattern as personService.create, not an upsert:
// a weigh-in never overwrites an earlier one, even logged the same day (two
// weigh-ins in one day both survive as separate points on the evolution
// chart).
export async function log(fastify: FastifyInstance, userId: string, body: LogWeightInput): Promise<WeightLog> {
  return createIdempotently(
    fastify,
    userId,
    'weight_log',
    body.idempotencyKey,
    body,
    async (entityId) => {
      const existing = await fastify.prisma.weightLog.findFirst({ where: { id: entityId, userId } })
      return existing ? toApiWeightLog(existing) : null
    },
    async () => {
      const weightLog = await fastify.prisma.weightLog.create({
        data: { userId, date: parseDateKey(body.date), weightKg: body.weightKg, waistCm: body.waistCm ?? null },
      })
      return { id: weightLog.id, entity: toApiWeightLog(weightLog) }
    },
  )
}

// Mel's decision (2026-07-21 UX review): append-only was deliberate to avoid
// silently rewriting history, but the only correction path (delete + relog)
// broke a plain typo's original creation date. A real update keeps the
// original `date`/`createdAt` provenance while letting the value be fixed.
export async function updateLog(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  body: UpdateWeightLogInput,
): Promise<WeightLog> {
  const existing = await fastify.prisma.weightLog.findFirst({ where: { id, userId } })
  if (!existing) {
    throw new NexusError('WEIGHT_LOG_NOT_FOUND', 404, 'Weight log not found')
  }
  const updated = await fastify.prisma.weightLog.update({
    where: { id },
    // A corrected scale weigh-in becomes Mel's own: the next Health Connect
    // push must not overwrite it (energy-service.ts::putDailyActivity).
    data: {
      date: parseDateKey(body.date),
      weightKg: body.weightKg,
      ...(body.waistCm !== undefined && { waistCm: body.waistCm }),
      source: 'manual',
    },
  })
  return toApiWeightLog(updated)
}

export async function getLogs(fastify: FastifyInstance, userId: string): Promise<WeightLog[]> {
  const logs = await fastify.prisma.weightLog.findMany({
    where: { userId, source: { not: 'dismissed' } },
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
  })
  return logs.map(toApiWeightLog)
}

// Review addition: append-only means a weigh-in never gets *overwritten*,
// but with no delete either, a fat-fingered entry (784 instead of 78.4)
// would be permanent for the life of the account — the one correction path
// this feature needs without becoming a full edit UI.
export async function deleteLog(fastify: FastifyInstance, userId: string, id: string): Promise<void> {
  const log = await fastify.prisma.weightLog.findFirst({ where: { id, userId } })
  if (!log) {
    throw new NexusError('WEIGHT_LOG_NOT_FOUND', 404, 'Weight log not found')
  }
  try {
    if (log.source === 'healthconnect') {
      // Deleting a scale weigh-in hides it instead: deleted, the next Health
      // Connect push (14-day lookback) would recreate it.
      await fastify.prisma.weightLog.update({ where: { id }, data: { source: 'dismissed' } })
      return
    }
    await fastify.prisma.weightLog.delete({ where: { id } })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      throw new NexusError('WEIGHT_LOG_NOT_FOUND', 404, 'Weight log not found')
    }
    throw err
  }
}
