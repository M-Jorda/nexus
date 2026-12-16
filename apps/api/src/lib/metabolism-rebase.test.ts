import { describe, expect, it } from 'vitest'
import { rebaseMetabolism, weekMeanWeight } from './metabolism-rebase.js'

const at = (iso: string) => new Date(iso)

describe('weekMeanWeight', () => {
  it('averages the last weigh-in of each day', () => {
    expect(
      weekMeanWeight([
        { date: '2026-09-28', weightKg: 80, createdAt: at('2026-09-28T07:00:00Z') },
        { date: '2026-09-28', weightKg: 79, createdAt: at('2026-09-28T20:00:00Z') },
        { date: '2026-09-30', weightKg: 78, createdAt: at('2026-09-30T07:00:00Z') },
      ]),
    ).toBe(78.5)
  })

  it('is null without weigh-ins', () => {
    expect(weekMeanWeight([])).toBeNull()
  })
})

describe('rebaseMetabolism', () => {
  const base = {
    bmrKcal: 1900,
    bmrWeightKg: 80,
    dailyDeficitKcal: 500,
    targets: { calories: 1400, protein: 140, carbs: 105, fat: 47 },
  }

  it('moves the metabolism by 10 kcal per kg and keeps the deficit and macro shares', () => {
    const result = rebaseMetabolism(base, 78)
    expect(result).toEqual({
      bmrKcal: 1880,
      bmrWeightKg: 78,
      targets: { calories: 1380, protein: 138, carbs: 104, fat: 46 },
    })
  })

  it('changes nothing for the same weight', () => {
    expect(rebaseMetabolism(base, 80.04)).toBeNull()
    expect(rebaseMetabolism(base, null)).toBeNull()
  })

  it('moves the metabolism alone when no deficit was chosen', () => {
    expect(rebaseMetabolism({ ...base, dailyDeficitKcal: null }, 82)).toEqual({
      bmrKcal: 1920,
      bmrWeightKg: 82,
      targets: null,
    })
  })
})
