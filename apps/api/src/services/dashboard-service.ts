import type { FastifyInstance } from 'fastify'
import type { DashboardSummary } from '@nexus/types'
import * as habitService from './habit-service.js'
import * as eventService from './event-service.js'
import * as noteService from './note-service.js'
import * as nutritionService from './nutrition-service.js'
import * as userService from './user-service.js'
import * as workoutService from './workout-service.js'
import { addDays } from '../lib/day-keys.js'

const RECENT_NOTES_LIMIT = 3
const UPCOMING_EVENTS_DAYS = 7

function todayDateKey(): string {
  return new Date().toISOString().slice(0, 10)
}

// Each sub-fetch is isolated so one module's failure (e.g. a transient
// Open Food Facts network error surfacing through nutrition's stack) can't
// take down the whole dashboard — AC3 requires partial results, not a total
// failure. Errors are logged and the section falls back to its empty shape.
async function settle<T>(
  fastify: FastifyInstance,
  label: string,
  fn: () => Promise<T>,
  fallback: T,
): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    fastify.log.error(
      { err, section: label },
      'dashboard-service: sub-query failed, using fallback',
    )
    return fallback
  }
}

export async function getSummary(
  fastify: FastifyInstance,
  userId: string,
  date?: string,
): Promise<DashboardSummary> {
  // The server only knows its own clock (UTC in the Docker container) — a
  // caller near local midnight would otherwise get "today" bucketed to the
  // wrong day. Clients pass their own locally-computed date; this UTC
  // fallback only kicks in for callers that omit it.
  const today = date ?? todayDateKey()

  const [habits, todayEvents, upcomingEvents, notes, nutritionLogs, profile, workouts] =
    await Promise.all([
      settle(fastify, 'habits', () => habitService.list(fastify, userId), []),
      settle(fastify, 'events.today', () => eventService.list(fastify, userId, today, today), []),
      settle(
        fastify,
        'events.upcoming',
        () =>
          eventService.list(
            fastify,
            userId,
            addDays(today, 1),
            addDays(today, UPCOMING_EVENTS_DAYS),
          ),
        [],
      ),
      settle(fastify, 'notes', () => noteService.list(fastify, userId), {
        items: [],
        nextCursor: null,
      }),
      settle(fastify, 'nutrition', () => nutritionService.getLogs(fastify, userId, today), {
        entries: [],
        totals: { calories: 0, protein: 0, carbs: 0, fat: 0 },
      }),
      settle(fastify, 'user', () => userService.getMe(fastify, userId), {
        id: userId,
        email: '',
        nutritionTargets: null,
        personalInfo: null,
      }),
      settle(
        fastify,
        'workouts',
        () => workoutService.listForDashboard(fastify, userId, today),
        [],
      ),
    ])

  return {
    habits: {
      pending: habits.filter((h) => !h.completedToday),
      completedToday: habits.filter((h) => h.completedToday).length,
      totalToday: habits.length,
    },
    events: {
      today: todayEvents,
      upcoming: upcomingEvents,
    },
    notes: {
      recent: notes.items.slice(0, RECENT_NOTES_LIMIT),
    },
    nutrition: {
      totalCalories: nutritionLogs.totals.calories,
      targets: profile.nutritionTargets,
      macros: {
        protein: nutritionLogs.totals.protein,
        carbs: nutritionLogs.totals.carbs,
        fat: nutritionLogs.totals.fat,
      },
    },
    streaks: {
      active: habits.filter((h) => h.streak > 0).map((habit) => ({ habit, streak: habit.streak })),
    },
    workouts: {
      today: workouts,
    },
  }
}
