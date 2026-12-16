import { describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { Frequency } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import * as habitService from './habit-service.js'
import { computeStreak } from './habit-service.js'

const USER_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222'

function day(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`)
}

interface FakeHabit {
  id: string
  userId: string
  name: string
  icon: string
  colour: string
  frequency: string
  archived: boolean
  createdAt: Date
  updatedAt: Date
}

interface FakeHabitLog {
  id: string
  habitId: string
  userId: string
  date: Date
  completed: boolean
  createdAt: Date
}

function makeFakeFastify(initialHabits: FakeHabit[] = []): FastifyInstance {
  const habits = new Map(initialHabits.map((h) => [h.id, h]))
  const logs: FakeHabitLog[] = []
  let habitCounter = 0
  let logCounter = 0

  return {
    prisma: {
      habit: {
        create: vi.fn(async ({ data }: { data: Partial<FakeHabit> & { userId: string; name: string } }) => {
          habitCounter += 1
          const habit: FakeHabit = {
            id: `habit-${habitCounter}`,
            userId: data.userId,
            name: data.name,
            icon: data.icon ?? '✅',
            colour: data.colour ?? '#4F7FFA',
            frequency: data.frequency ?? 'daily',
            archived: false,
            createdAt: new Date(2026, 0, habitCounter),
            updatedAt: new Date(2026, 0, habitCounter),
          }
          habits.set(habit.id, habit)
          return { ...habit }
        }),
        findMany: vi.fn(async ({ where }: { where: { userId: string; archived?: boolean } }) => {
          return [...habits.values()].filter(
            (h) => h.userId === where.userId && (where.archived === undefined || h.archived === where.archived),
          )
        }),
        findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) => {
          const habit = habits.get(where.id)
          if (!habit || habit.userId !== where.userId) return null
          return { ...habit }
        }),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<FakeHabit> }) => {
          const habit = habits.get(where.id)
          if (!habit) throw new Error('not found')
          Object.assign(habit, data, { updatedAt: new Date(2026, 1, 1) })
          return { ...habit }
        }),
      },
      habitLog: {
        findMany: vi.fn(async ({ where }: { where: { habitId: string | { in: string[] } } }) => {
          const ids = typeof where.habitId === 'string' ? [where.habitId] : where.habitId.in
          return logs.filter((l) => ids.includes(l.habitId)).map((l) => ({ ...l }))
        }),
        upsert: vi.fn(
          async ({
            where,
            create,
            update,
          }: {
            where: { habitId_date: { habitId: string; date: Date } }
            create: Omit<FakeHabitLog, 'id' | 'createdAt'>
            update: { completed: boolean }
          }) => {
            const existing = logs.find(
              (l) => l.habitId === where.habitId_date.habitId && l.date.getTime() === where.habitId_date.date.getTime(),
            )
            if (existing) {
              existing.completed = update.completed
              return { ...existing }
            }
            logCounter += 1
            const log: FakeHabitLog = { id: `log-${logCounter}`, createdAt: new Date(), ...create }
            logs.push(log)
            return { ...log }
          },
        ),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any
}

describe('computeStreak', () => {
  it('AC2: 5 consecutive completed daily logs yields streak 5', () => {
    const logs = ['2026-06-14', '2026-06-15', '2026-06-16', '2026-06-17', '2026-06-18'].map((d) => ({
      date: day(d),
      completed: true,
    }))
    expect(computeStreak(logs, Frequency.DAILY)).toBe(5)
  })

  it('AC3: a skipped most-recent day breaks the streak to 0', () => {
    const logs = [
      { date: day('2026-06-16'), completed: true },
      { date: day('2026-06-17'), completed: true },
      { date: day('2026-06-18'), completed: false },
    ]
    expect(computeStreak(logs, Frequency.DAILY)).toBe(0)
  })

  it('stops counting at the first gap (missing day) walking backward', () => {
    const logs = [
      { date: day('2026-06-10'), completed: true },
      { date: day('2026-06-17'), completed: true },
      { date: day('2026-06-18'), completed: true },
    ]
    expect(computeStreak(logs, Frequency.DAILY)).toBe(2)
  })

  it('returns 0 for a habit with no logs', () => {
    expect(computeStreak([], Frequency.DAILY)).toBe(0)
  })

  it('counts consecutive weeks for a weekly habit', () => {
    const logs = [
      { date: day('2026-06-01'), completed: true }, // week of June 1
      { date: day('2026-06-10'), completed: true }, // following week
    ]
    expect(computeStreak(logs, Frequency.WEEKLY)).toBe(2)
  })
})

describe('habit-service', () => {
  describe('create', () => {
    it('AC1: creates a habit with streak 0', async () => {
      const fastify = makeFakeFastify()
      const habit = await habitService.create(fastify, USER_ID, {
        name: 'Drink water',
        icon: '💧',
        colour: '#4F7FFA',
        frequency: Frequency.DAILY,
      })

      expect(habit.name).toBe('Drink water')
      expect(habit.streak).toBe(0)
      expect(habit.archived).toBe(false)
      expect(habit.completedToday).toBe(false)
    })
  })

  describe('logCompletion', () => {
    it("marks completedToday true after logging today's date as completed, false before", async () => {
      const fastify = makeFakeFastify()
      const habit = await habitService.create(fastify, USER_ID, {
        name: 'Meditate',
        icon: '🧘',
        colour: '#4F7FFA',
        frequency: Frequency.DAILY,
      })
      expect(habit.completedToday).toBe(false)

      const todayKey = new Date().toISOString().slice(0, 10)
      const updated = await habitService.logCompletion(fastify, USER_ID, habit.id, {
        completed: true,
        date: todayKey,
      })

      expect(updated.completedToday).toBe(true)
    })

    it('AC2: recomputes the streak after logging a completed day', async () => {
      const fastify = makeFakeFastify()
      const habit = await habitService.create(fastify, USER_ID, {
        name: 'Meditate',
        icon: '🧘',
        colour: '#4F7FFA',
        frequency: Frequency.DAILY,
      })

      for (const d of ['2026-06-14', '2026-06-15', '2026-06-16', '2026-06-17', '2026-06-18']) {
        await habitService.logCompletion(fastify, USER_ID, habit.id, { completed: true, date: d })
      }
      const updated = await habitService.logCompletion(fastify, USER_ID, habit.id, {
        completed: true,
        date: '2026-06-18',
      })

      expect(updated.streak).toBe(5)
    })

    it('AC3: a skipped day resets the streak to 0', async () => {
      const fastify = makeFakeFastify()
      const habit = await habitService.create(fastify, USER_ID, {
        name: 'Meditate',
        icon: '🧘',
        colour: '#4F7FFA',
        frequency: Frequency.DAILY,
      })
      await habitService.logCompletion(fastify, USER_ID, habit.id, { completed: true, date: '2026-06-17' })
      const updated = await habitService.logCompletion(fastify, USER_ID, habit.id, {
        completed: false,
        date: '2026-06-18',
      })

      expect(updated.streak).toBe(0)
    })

    it('a second log for the same date overwrites rather than duplicates', async () => {
      const fastify = makeFakeFastify()
      const habit = await habitService.create(fastify, USER_ID, {
        name: 'Meditate',
        icon: '🧘',
        colour: '#4F7FFA',
        frequency: Frequency.DAILY,
      })
      await habitService.logCompletion(fastify, USER_ID, habit.id, { completed: true, date: '2026-06-18' })
      const updated = await habitService.logCompletion(fastify, USER_ID, habit.id, {
        completed: false,
        date: '2026-06-18',
      })

      expect(updated.streak).toBe(0)
    })

    it('throws HABIT_NOT_FOUND for a habit owned by a different user', async () => {
      const fastify = makeFakeFastify()
      const habit = await habitService.create(fastify, OTHER_USER_ID, {
        name: 'Not mine',
        icon: '❌',
        colour: '#4F7FFA',
        frequency: Frequency.DAILY,
      })

      await expect(
        habitService.logCompletion(fastify, USER_ID, habit.id, { completed: true, date: '2026-06-18' }),
      ).rejects.toMatchObject({ code: 'HABIT_NOT_FOUND', statusCode: 404 })
    })
  })

  describe('update', () => {
    it('AC4: archiving removes the habit from the active list()', async () => {
      const fastify = makeFakeFastify()
      const habit = await habitService.create(fastify, USER_ID, {
        name: 'Run',
        icon: '🏃',
        colour: '#4F7FFA',
        frequency: Frequency.DAILY,
      })

      await habitService.update(fastify, USER_ID, habit.id, { archived: true })
      const active = await habitService.list(fastify, USER_ID)

      expect(active).toHaveLength(0)
    })

    it('throws HABIT_NOT_FOUND for a habit owned by a different user', async () => {
      const fastify = makeFakeFastify()
      const habit = await habitService.create(fastify, OTHER_USER_ID, {
        name: 'Not mine',
        icon: '❌',
        colour: '#4F7FFA',
        frequency: Frequency.DAILY,
      })

      await expect(habitService.update(fastify, USER_ID, habit.id, { name: 'hijack' })).rejects.toThrow(NexusError)
    })
  })

  describe('list', () => {
    it('AC5: returns active habits with their current streak', async () => {
      const fastify = makeFakeFastify()
      const habit = await habitService.create(fastify, USER_ID, {
        name: 'Stretch',
        icon: '🤸',
        colour: '#4F7FFA',
        frequency: Frequency.DAILY,
      })
      await habitService.logCompletion(fastify, USER_ID, habit.id, { completed: true, date: '2026-06-17' })
      await habitService.logCompletion(fastify, USER_ID, habit.id, { completed: true, date: '2026-06-18' })

      const active = await habitService.list(fastify, USER_ID)

      expect(active).toHaveLength(1)
      expect(active[0]?.streak).toBe(2)
    })
  })
})
