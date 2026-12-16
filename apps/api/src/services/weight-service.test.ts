import { describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { NexusError } from '../lib/nexus-error.js'
import * as weightService from './weight-service.js'

const USER_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222'

interface FakeWeightLog {
  id: string
  userId: string
  date: Date
  weightKg: number
  createdAt: Date
}

function makeFakeFastify(): FastifyInstance {
  const logs: FakeWeightLog[] = []
  let counter = 0

  return {
    prisma: {
      weightLog: {
        findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) => {
          const log = logs.find((l) => l.id === where.id && l.userId === where.userId)
          return log ? { ...log } : null
        }),
        findMany: vi.fn(async ({ where }: { where: { userId: string } }) => {
          return logs
            .filter((l) => l.userId === where.userId)
            .sort((a, b) => a.date.getTime() - b.date.getTime() || a.createdAt.getTime() - b.createdAt.getTime())
            .map((l) => ({ ...l }))
        }),
        create: vi.fn(async ({ data }: { data: Omit<FakeWeightLog, 'id' | 'createdAt'> }) => {
          counter += 1
          const log: FakeWeightLog = { id: `weight-${counter}`, createdAt: new Date(), ...data }
          logs.push(log)
          return { ...log }
        }),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => {
          const index = logs.findIndex((l) => l.id === where.id)
          if (index === -1) {
            const err = new Error('Record not found') as Error & { code: string }
            err.code = 'P2025'
            throw err
          }
          const [removed] = logs.splice(index, 1)
          return removed
        }),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: { date: Date; weightKg: number } }) => {
          const log = logs.find((l) => l.id === where.id)
          if (!log) {
            const err = new Error('Record not found') as Error & { code: string }
            err.code = 'P2025'
            throw err
          }
          log.date = data.date
          log.weightKg = data.weightKg
          return { ...log }
        }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any
}

describe('weight-service', () => {
  describe('log', () => {
    it('creates a new entry', async () => {
      const fastify = makeFakeFastify()

      const log = await weightService.log(fastify, USER_ID, { date: '2026-07-20', weightKg: 78.4 })

      expect(log).toMatchObject({ userId: USER_ID, date: '2026-07-20', weightKg: 78.4 })
    })

    it('keeps both entries when logging the same day twice — nothing is ever overwritten', async () => {
      const fastify = makeFakeFastify()

      await weightService.log(fastify, USER_ID, { date: '2026-07-20', weightKg: 78.4 })
      await weightService.log(fastify, USER_ID, { date: '2026-07-20', weightKg: 78.1 })

      const logs = await weightService.getLogs(fastify, USER_ID)
      expect(logs).toHaveLength(2)
      expect(logs.map((l) => l.weightKg)).toEqual([78.4, 78.1])
    })
  })

  describe('getLogs', () => {
    it('returns entries ordered by date and scoped to the caller', async () => {
      const fastify = makeFakeFastify()

      await weightService.log(fastify, USER_ID, { date: '2026-07-19', weightKg: 78.6 })
      await weightService.log(fastify, USER_ID, { date: '2026-07-18', weightKg: 78.9 })
      await weightService.log(fastify, OTHER_USER_ID, { date: '2026-07-18', weightKg: 60 })

      const logs = await weightService.getLogs(fastify, USER_ID)

      expect(logs.map((l) => l.date)).toEqual(['2026-07-18', '2026-07-19'])
      expect(logs.every((l) => l.userId === USER_ID)).toBe(true)
    })
  })

  describe('updateLog', () => {
    it('corrects a mistaken entry in place, keeping its id', async () => {
      const fastify = makeFakeFastify()
      const log = await weightService.log(fastify, USER_ID, { date: '2026-07-20', weightKg: 784 })

      const updated = await weightService.updateLog(fastify, USER_ID, log.id, { date: '2026-07-20', weightKg: 78.4 })

      expect(updated).toMatchObject({ id: log.id, date: '2026-07-20', weightKg: 78.4 })
      const logs = await weightService.getLogs(fastify, USER_ID)
      expect(logs).toHaveLength(1)
      expect(logs[0]?.weightKg).toBe(78.4)
    })

    it('throws WEIGHT_LOG_NOT_FOUND for an entry owned by a different user', async () => {
      const fastify = makeFakeFastify()
      const log = await weightService.log(fastify, OTHER_USER_ID, { date: '2026-07-20', weightKg: 60 })

      await expect(
        weightService.updateLog(fastify, USER_ID, log.id, { date: '2026-07-20', weightKg: 61 }),
      ).rejects.toMatchObject({ code: 'WEIGHT_LOG_NOT_FOUND', statusCode: 404 })
    })

    it('throws WEIGHT_LOG_NOT_FOUND for a nonexistent id', async () => {
      const fastify = makeFakeFastify()
      await expect(
        weightService.updateLog(fastify, USER_ID, 'does-not-exist', { date: '2026-07-20', weightKg: 61 }),
      ).rejects.toMatchObject({ code: 'WEIGHT_LOG_NOT_FOUND', statusCode: 404 })
    })
  })

  describe('deleteLog', () => {
    it('removes a mistaken entry (the only correction path for an append-only log)', async () => {
      const fastify = makeFakeFastify()
      const log = await weightService.log(fastify, USER_ID, { date: '2026-07-20', weightKg: 784 })

      await weightService.deleteLog(fastify, USER_ID, log.id)

      const logs = await weightService.getLogs(fastify, USER_ID)
      expect(logs).toHaveLength(0)
    })

    it('throws WEIGHT_LOG_NOT_FOUND for an entry owned by a different user', async () => {
      const fastify = makeFakeFastify()
      const log = await weightService.log(fastify, OTHER_USER_ID, { date: '2026-07-20', weightKg: 60 })

      await expect(weightService.deleteLog(fastify, USER_ID, log.id)).rejects.toThrow(NexusError)
      await expect(weightService.deleteLog(fastify, USER_ID, log.id)).rejects.toMatchObject({
        code: 'WEIGHT_LOG_NOT_FOUND',
        statusCode: 404,
      })
    })

    it('throws WEIGHT_LOG_NOT_FOUND for a nonexistent id', async () => {
      const fastify = makeFakeFastify()
      await expect(weightService.deleteLog(fastify, USER_ID, 'does-not-exist')).rejects.toMatchObject({
        code: 'WEIGHT_LOG_NOT_FOUND',
        statusCode: 404,
      })
    })
  })
})
