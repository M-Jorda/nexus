import { describe, expect, it } from 'vitest'
import { buildPractice, type PracticeData } from '@nexus/types'

// Mel, 2026-10-10 — Cap: a socle done N times a week.
const base: Omit<PracticeData, 'socles' | 'logs'> = {
  day: '2026-10-14', // a Wednesday
  steps: null,
  stepsGoal: 10_000,
  workoutDone: false,
  examenDone: false,
  absences: [],
  learnings: {},
}
const socle = (id: string, timesPerWeek: number | null) => ({
  id,
  name: id,
  required: true,
  autoRule: null,
  minimal: null,
  createdDay: '2026-09-01',
  timesPerWeek,
})
const done = (habitId: string, ...dates: string[]) =>
  dates.map((date) => ({ habitId, date, completed: true }))

describe('a socle N times a week', () => {
  it("counts this week's days, and weeks in a row at the target", () => {
    const practice = buildPractice({
      ...base,
      socles: [socle('sport', 3)],
      // Last two weeks at 3, this week 2 so far.
      logs: done(
        'sport',
        '2026-09-29',
        '2026-10-01',
        '2026-10-03',
        '2026-10-06',
        '2026-10-08',
        '2026-10-10',
        '2026-10-12',
        '2026-10-13',
      ),
    })
    expect(practice.socles[0]).toMatchObject({
      timesPerWeek: 3,
      week: { done: 2, target: 3 },
      streak: 2,
      struggling: false,
    })
  })

  it("doesn't count in a full day: the daily ones make it", () => {
    const practice = buildPractice({
      ...base,
      socles: [socle('lire', null), socle('sport', 3)],
      logs: done('lire', '2026-10-13', '2026-10-14'),
    })
    expect(practice.fullDaysStreak).toBe(2)
    expect(practice.socles[0]).toMatchObject({ timesPerWeek: null, week: null })
  })
})
