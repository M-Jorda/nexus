import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import type { Habit } from '@nexus/types'
import * as habitService from './habit-service.js'
import * as eventService from './event-service.js'
import * as noteService from './note-service.js'
import * as nutritionService from './nutrition-service.js'
import * as userService from './user-service.js'
import * as workoutService from './workout-service.js'
import * as dashboardService from './dashboard-service.js'

vi.mock('./habit-service.js')
vi.mock('./event-service.js')
vi.mock('./note-service.js')
vi.mock('./nutrition-service.js')
vi.mock('./user-service.js')
vi.mock('./workout-service.js')

const USER_ID = '11111111-1111-4111-8111-111111111111'

function fakeHabit(overrides: Partial<Habit>): Habit {
  return {
    id: 'habit-1',
    userId: USER_ID,
    name: 'Drink water',
    icon: '💧',
    colour: '#4F7FFA',
    frequency: 'daily' as Habit['frequency'],
    streak: 0,
    completedToday: false,
    archived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const fakeFastify = { log: { error: vi.fn() } } as unknown as FastifyInstance

describe('dashboard-service', () => {
  beforeEach(() => {
    vi.mocked(noteService.list).mockResolvedValue({ items: [], nextCursor: null })
    vi.mocked(eventService.list).mockResolvedValue([])
    vi.mocked(nutritionService.getLogs).mockResolvedValue({
      entries: [],
      totals: { calories: 0, protein: 0, carbs: 0, fat: 0 },
    })
    vi.mocked(userService.getMe).mockResolvedValue({
      id: USER_ID,
      email: 'mel@example.com',
      nutritionTargets: null,
      personalInfo: null,
    })
    vi.mocked(habitService.list).mockResolvedValue([])
    vi.mocked(workoutService.listForDashboard).mockResolvedValue([])
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  it('AC1: aggregates pending/completed habits from the habit list', async () => {
    vi.mocked(habitService.list).mockResolvedValue([
      fakeHabit({ id: 'h1', completedToday: true, streak: 3 }),
      fakeHabit({ id: 'h2', completedToday: false, streak: 0 }),
    ])

    const summary = await dashboardService.getSummary(fakeFastify, USER_ID)

    expect(summary.habits.totalToday).toBe(2)
    expect(summary.habits.completedToday).toBe(1)
    expect(summary.habits.pending.map((h) => h.id)).toEqual(['h2'])
  })

  it('AC1: only habits with a positive streak appear in active streaks', async () => {
    vi.mocked(habitService.list).mockResolvedValue([
      fakeHabit({ id: 'h1', streak: 5 }),
      fakeHabit({ id: 'h2', streak: 0 }),
    ])

    const summary = await dashboardService.getSummary(fakeFastify, USER_ID)

    expect(summary.streaks.active).toEqual([
      { habit: expect.objectContaining({ id: 'h1' }), streak: 5 },
    ])
  })

  it('AC1: notes.recent is capped at 3 even if more are returned', async () => {
    vi.mocked(noteService.list).mockResolvedValue({
      items: Array.from({ length: 5 }, (_, i) => ({
        id: `note-${i}`,
        userId: USER_ID,
        content: `Note ${i}`,
        tags: [],
        language: null,
        pendingTranscription: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })),
      nextCursor: null,
    })

    const summary = await dashboardService.getSummary(fakeFastify, USER_ID)

    expect(summary.notes.recent).toHaveLength(3)
  })

  it("AC1: nutrition totals and targets are pulled from today's log and user profile", async () => {
    vi.mocked(nutritionService.getLogs).mockResolvedValue({
      entries: [],
      totals: { calories: 1200, protein: 80, carbs: 100, fat: 40 },
    })
    vi.mocked(userService.getMe).mockResolvedValue({
      id: USER_ID,
      email: 'mel@example.com',
      nutritionTargets: { calories: 2000, protein: 150, carbs: 200, fat: 65 },
      personalInfo: null,
    })

    const summary = await dashboardService.getSummary(fakeFastify, USER_ID)

    expect(summary.nutrition.totalCalories).toBe(1200)
    expect(summary.nutrition.targets).toEqual({ calories: 2000, protein: 150, carbs: 200, fat: 65 })
    expect(summary.nutrition.macros).toEqual({ protein: 80, carbs: 100, fat: 40 })
  })

  it('AC2: fetches events split into today and the next 7 days as separate calls', async () => {
    await dashboardService.getSummary(fakeFastify, USER_ID)

    expect(eventService.list).toHaveBeenCalledTimes(2)
    const [todayCall, upcomingCall] = vi.mocked(eventService.list).mock.calls
    expect(todayCall![1]).toBe(USER_ID)
    expect(todayCall![2]).toBe(todayCall![3]) // today's call uses the same from/to
    expect(upcomingCall![2]).not.toBe(upcomingCall![3]) // upcoming spans a range
  })

  it('AC3: a failing sub-query does not fail the whole summary — other sections still populate', async () => {
    vi.mocked(habitService.list).mockRejectedValue(new Error('DB unavailable'))
    vi.mocked(noteService.list).mockResolvedValue({
      items: [
        {
          id: 'note-1',
          userId: USER_ID,
          content: 'Still here',
          tags: [],
          language: null,
          pendingTranscription: false,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      nextCursor: null,
    })

    const summary = await dashboardService.getSummary(fakeFastify, USER_ID)

    expect(summary.habits).toEqual({ pending: [], completedToday: 0, totalToday: 0 })
    expect(summary.notes.recent).toHaveLength(1)
  })

  it("12.2 AC4: lists today's workouts for the requested date", async () => {
    const workout = { id: 'w1', name: 'Push', exerciseCount: 5, completedSetCount: 14 }
    vi.mocked(workoutService.listForDashboard).mockResolvedValue([workout])

    const summary = await dashboardService.getSummary(fakeFastify, USER_ID, '2026-09-23')

    expect(workoutService.listForDashboard).toHaveBeenCalledWith(fakeFastify, USER_ID, '2026-09-23')
    expect(summary.workouts).toEqual({ today: [workout] })
  })

  it('12.2 AC4: a failing workout query falls back to an empty list without failing the summary', async () => {
    vi.mocked(workoutService.listForDashboard).mockRejectedValue(new Error('DB unavailable'))
    vi.mocked(habitService.list).mockResolvedValue([fakeHabit({ id: 'h1' })])

    const summary = await dashboardService.getSummary(fakeFastify, USER_ID)

    // No date param: falls back to the server's UTC day, like every section.
    expect(vi.mocked(workoutService.listForDashboard).mock.calls[0]![2]).toBe(
      new Date().toISOString().slice(0, 10),
    )
    expect(summary.workouts).toEqual({ today: [] })
    expect(summary.habits.totalToday).toBe(1)
  })
})
