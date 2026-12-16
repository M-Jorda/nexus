import { describe, expect, it } from 'vitest'
import { addDays, type EnergyDay } from '@nexus/types'
import { analyzeWeeks } from './weight-review.js'

// Sunday 2026-10-04; 6 weeks back to Monday 2026-08-24, and 3 days after.
const WEEK_END = '2026-10-04'
const FIRST = '2026-08-21'

function month(make: (index: number, date: string) => Partial<EnergyDay>): EnergyDay[] {
  return Array.from({ length: 48 }, (_, index) => {
    const date = addDays(FIRST, index)
    return {
      date,
      intakeKcal: 1800,
      bmrKcal: 1750,
      activityKcal: 300,
      activitySource: 'steps',
      watchKcal: null,
      tdeeKcal: 2100,
      measuredWeightKg: null,
      trendWeightKg: 80,
      estimatedWeightKg: 80,
      projected: false,
      partial: false,
      incomplete: false,
      steps: null,
      sleepMinutes: null,
      restingHeartRate: null,
      ...make(index, date),
    }
  })
}

// A weigh-in every other day on a straight line of `perWeek` kg.
const scale = (perWeek: number) => (index: number) =>
  index % 2 === 0 ? { measuredWeightKg: Math.round((80 + (perWeek / 7) * index) * 100) / 100 } : {}

describe('analyzeWeeks (the Sunday review)', () => {
  it('a steady faster loss than the calories say: a higher metabolism, proposed', () => {
    // −300 kcal a day predicts −0.27 kg a week; the scale says −0.5.
    const result = analyzeWeeks(month(scale(-0.5)), 1, WEEK_END)
    expect(result.weeks).toHaveLength(6)
    expect(result.weeks[5]!.weekStart).toBe('2026-09-28')
    expect(result.weeks[5]!.predictedKg).toBeCloseTo(-0.27, 2)
    expect(result.weeks[5]!.observedKg).toBeCloseTo(-0.5, 1)
    expect(result.finding).toBe('metabolism')
    expect(result.meanGapKcalPerDay).toBeGreaterThan(200)
    expect(result.proposal).toEqual({ kind: 'bmr', fromKcal: 1750, toKcal: expect.any(Number) })
    expect(result.proposal!.toKcal).toBeGreaterThan(1950)
  })

  it('nothing to correct when the scale follows the calories', () => {
    const result = analyzeWeeks(month(scale(-0.27)), 1, WEEK_END)
    expect(result.finding).toBe('none')
    expect(result.proposal).toBeNull()
  })

  it('says so without weigh-ins', () => {
    expect(
      analyzeWeeks(
        month(() => ({})),
        1,
        WEEK_END,
      ).finding,
    ).toBe('not-enough-data')
  })

  it('a slower loss with light weekends: meals likely missing', () => {
    const days = month((index, date) => ({
      ...scale(0)(index),
      intakeKcal: [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay()) ? 1300 : 2000,
    }))
    const result = analyzeWeeks(days, 1, WEEK_END)
    expect(result.meanGapKcalPerDay).toBeLessThan(-150)
    expect(result.finding).toBe('logging')
  })

  it('a gap that grows with the activity: the activity figure', () => {
    // Weeks alternate quiet and active; on active weeks the scale loses less.
    const days = month((index) => {
      const active = Math.floor((index + 3) / 7) % 2 === 1
      return {
        activityKcal: active ? 700 : 200,
        tdeeKcal: active ? 2500 : 2000,
        intakeKcal: 1800,
        ...(index % 2 === 0 ? { measuredWeightKg: 80 - 0.01 * index * (active ? 1 : 2) } : {}),
      }
    })
    const result = analyzeWeeks(days, 1, WEEK_END)
    expect(result.finding).toBe('activity')
  })

  it('leaves half-logged days out', () => {
    const days = month((index) => ({ ...scale(-0.5)(index), incomplete: index % 7 < 4 }))
    // 3 complete days a week at most: no week speaks.
    expect(analyzeWeeks(days, 1, WEEK_END).finding).toBe('not-enough-data')
  })
})
