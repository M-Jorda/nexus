import { describe, expect, it } from 'vitest'
import { detectTrends, templateAlert, type WeightContext } from './coach-trends.js'
import type { HealthData } from './health-context-service.js'

const d = (iso: string) => new Date(`${iso}T00:00:00Z`)
const TODAY = '2026-09-25'
const empty: HealthData = { targets: null, meals: [], weighIns: [], workouts: [], activity: [] }
const targets = { calories: 2000, protein: 150, carbs: 200, fat: 60 }
const meals = (days: string[], calories: number, protein: number) =>
  days.map((date) => ({ date: d(date), calories, protein, carbs: 0, fat: 0 }))
const kinds = (data: HealthData) => detectTrends(data, TODAY).map((t) => t.kind)

describe('detectTrends', () => {
  it('nothing without data', () => {
    expect(kinds(empty)).toEqual([])
  })

  it('protein low over the last logged days (today excluded), not when on target', () => {
    const days = ['2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24']
    const low = { ...empty, targets, meals: [...meals(days, 1800, 100), ...meals([TODAY], 500, 5)] }
    expect(detectTrends(low, TODAY)).toEqual([
      { kind: 'protein_low', facts: { average: 100, target: 150, days: 4 } },
    ])
    expect(kinds({ ...empty, targets, meals: meals(days, 1800, 140) })).toEqual([])
    expect(kinds({ ...empty, targets, meals: meals(days.slice(0, 2), 1800, 50) })).toEqual([])
  })

  it('calories above target on 4 of the last 5 logged days', () => {
    const days = ['2026-09-20', '2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24']
    expect(kinds({ ...empty, targets, meals: meals(days, 2400, 150) })).toContain('calories_high')
    expect(kinds({ ...empty, targets, meals: meals(days.slice(0, 3), 2400, 150) })).not.toContain(
      'calories_high',
    )
  })

  it("calories: the day's activity raises its goal, as on the Nutrition screen", () => {
    const days = ['2026-09-20', '2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24']
    const data = {
      ...empty,
      targets: { ...targets, calories: 1200 },
      meals: meals(days, 1500, 150),
    }
    expect(kinds(data)).toContain('calories_high')
    const active = new Map(days.map((date) => [date, 400]))
    expect(detectTrends(data, TODAY, active).map((t) => t.kind)).not.toContain('calories_high')
    const light = new Map(days.map((date) => [date, 100]))
    expect(detectTrends(data, TODAY, light)).toContainEqual({
      kind: 'calories_high',
      facts: { days: 5, of: 5, average: 1500, targetWithActivity: 1300 },
    })
  })

  it('no workout for 6+ days, only if Mel trains at all', () => {
    const workout = (date: string, completedSets: number) => ({
      date: d(date),
      name: 'Séance',
      perceivedEffort: null,
      exercises: [{ name: 'Squat', completedSets }],
    })
    expect(detectTrends({ ...empty, workouts: [workout('2026-09-18', 3)] }, TODAY)).toEqual([
      { kind: 'no_workout', facts: { days: 7, last: '2026-09-18' } },
    ])
    expect(kinds({ ...empty, workouts: [workout('2026-09-22', 3)] })).toEqual([])
    expect(kinds({ ...empty, workouts: [workout('2026-09-15', 0)] })).toEqual([])
  })

  it('weight flat without a deficit is no plateau (2026-10-04)', () => {
    const weigh = (pairs: Array<[string, number]>) =>
      pairs.map(([date, weightKg]) => ({ date: d(date), weightKg }))
    const flat = weigh([
      ['2026-09-06', 80],
      ['2026-09-15', 80.1],
      ['2026-09-24', 79.9],
    ])
    expect(kinds({ ...empty, weighIns: flat })).toEqual([])
  })

  it('short sleep on average over the last nights', () => {
    const nights = (minutes: number) =>
      ['2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24'].map((date) => ({
        date: d(date),
        steps: null,
        sleepMinutes: minutes,
        activeKcal: null,
      }))
    expect(kinds({ ...empty, activity: nights(350) })).toEqual(['sleep_short'])
    expect(kinds({ ...empty, activity: nights(430) })).toEqual([])
  })

  it('deep sleep low on average over the last nights with stages (Mel, 2026-09-30)', () => {
    const nights = (deep: number) =>
      ['2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24'].map((date) => ({
        date: d(date),
        steps: null,
        sleepMinutes: 420,
        activeKcal: null,
        deepSleepMinutes: deep,
      }))
    const low = detectTrends({ ...empty, activity: nights(30) }, TODAY)
    expect(low).toEqual([
      { kind: 'sleep_deep_low', facts: { averageMinutes: 30, sharePercent: 7, nights: 4 } },
    ])
    expect(templateAlert(low[0]!).body).toContain('30 min')
    expect(kinds({ ...empty, activity: nights(70) })).toEqual([])
    // Too few nights with stages: nothing yet.
    expect(kinds({ ...empty, activity: nights(30).slice(0, 3) })).toEqual([])
  })

  it('blood oxygen low on 3 of the last nights measured', () => {
    const night = (date: string, spo2Avg: number, spo2Min: number) => ({
      date: d(date),
      steps: null,
      sleepMinutes: null,
      activeKcal: null,
      spo2Avg,
      spo2Min,
    })
    const low = detectTrends(
      {
        ...empty,
        activity: [
          night('2026-09-20', 96, 92),
          night('2026-09-21', 93, 90),
          night('2026-09-22', 95, 86),
          night('2026-09-23', 92, 89),
        ],
      },
      TODAY,
    )
    expect(low).toEqual([{ kind: 'spo2_low', facts: { nights: 3, of: 4, lowest: 86 } }])
    expect(templateAlert(low[0]!).title).toBe('Oxygène bas la nuit')
    expect(
      kinds({
        ...empty,
        activity: [
          night('2026-09-21', 93, 90),
          night('2026-09-22', 96, 92),
          night('2026-09-23', 97, 93),
        ],
      }),
    ).toEqual([])
  })

  it('every kind has a template text', () => {
    for (const trend of detectTrends(
      {
        ...empty,
        targets,
        meals: meals(
          ['2026-09-20', '2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24'],
          2400,
          90,
        ),
      },
      TODAY,
    )) {
      const text = templateAlert(trend)
      expect(text.title.length).toBeGreaterThan(0)
      expect(text.body).toMatch(/\d/)
    }
  })
})

// Mel, 2026-10-04 — the weight coach: 12 weeks of the energy estimate.
describe('detectTrends — the weight coach', () => {
  const shift = (key: string, days: number) =>
    new Date(Date.parse(`${key}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
  type Day = NonNullable<WeightContext['energy']>[number]
  // 84 days up to TODAY: `make` gets the days back from today.
  function energy(make: (back: number) => Partial<Day>): Day[] {
    return Array.from({ length: 84 }, (_, i) => {
      const back = 83 - i
      return {
        date: shift(TODAY, -back),
        intakeKcal: 1800,
        tdeeKcal: 2300,
        incomplete: false,
        partial: back === 0,
        measuredWeightKg: null,
        restingHeartRate: 55,
        sleepMinutes: 450,
        ...make(back),
      }
    })
  }
  const weightKinds = (context: WeightContext, data: HealthData = empty) =>
    detectTrends(data, TODAY, new Map(), context).map((t) => t.kind)
  // A weigh-in every other day at `perWeek` kg a week, ending at `end`.
  const scale =
    (perWeek: number, end = 80) =>
    (back: number) =>
      back % 2 === 0
        ? { measuredWeightKg: Math.round((end + (perWeek / 7) * -back) * 100) / 100 }
        : {}

  it('a plateau: flat for 3 weeks in a real deficit, not when eating at maintenance', () => {
    expect(weightKinds({ energy: energy(scale(0)) })).toContain('plateau')
    expect(
      weightKinds({ energy: energy((back) => ({ ...scale(0)(back), intakeKcal: 2300 })) }),
    ).not.toContain('plateau')
  })

  it('the pace: over 1 % of the weight a week, as advice', () => {
    const fast = detectTrends(empty, TODAY, new Map(), { energy: energy(scale(-1)) })
    expect(fast.find((t) => t.kind === 'pace_fast')?.facts).toMatchObject({ kgPerWeek: -1 })
    expect(weightKinds({ energy: energy(scale(-0.5)) })).not.toContain('pace_fast')
  })

  it('protein under 1.6 g/kg in a deficit', () => {
    const days = ['2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24']
    const data = { ...empty, meals: meals(days, 1800, 100) }
    expect(weightKinds({ energy: energy(scale(-0.5)) }, data)).toContain('protein_in_deficit')
    expect(
      weightKinds({ energy: energy(scale(-0.5)) }, { ...empty, meals: meals(days, 1800, 140) }),
    ).not.toContain('protein_in_deficit')
  })

  it('a diet break: 8 weeks of deficit and a signal (energy falling), not at 6 weeks', () => {
    const ratings = Array.from({ length: 28 }, (_, i) => ({
      date: shift(TODAY, -1 - i),
      rating: i < 7 ? 2 : 4,
    }))
    const breakTrend = detectTrends(empty, TODAY, new Map(), {
      energy: energy(scale(-0.5)),
      ratings,
    }).find((t) => t.kind === 'diet_break')
    expect(breakTrend?.facts).toMatchObject({ signals: 'énergie en baisse' })
    expect(Number(breakTrend?.facts.weeks)).toBeGreaterThanOrEqual(8)
    const sixWeeks = energy((back) => ({
      ...scale(-0.5)(back),
      intakeKcal: back > 42 ? 2300 : 1800,
    }))
    expect(weightKinds({ energy: sixWeeks, ratings })).not.toContain('diet_break')
  })

  it('a milestone crossed this week, once', () => {
    const goals = [
      { weightKg: 80.2, date: '2026-10-31' },
      { weightKg: 78, date: '2026-12-31' },
    ]
    const reached = detectTrends(empty, TODAY, new Map(), { energy: energy(scale(-0.5)), goals })
    expect(reached.find((t) => t.kind === 'milestone_reached')?.facts).toEqual({
      goalKg: 80.2,
      next: 78,
    })
    // Crossed weeks ago: no new alert.
    const old = [{ weightKg: 81, date: '2026-10-31' }]
    expect(weightKinds({ energy: energy(scale(-0.5)), goals: old })).not.toContain(
      'milestone_reached',
    )
  })
})
