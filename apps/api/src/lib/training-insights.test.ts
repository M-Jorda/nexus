import { describe, expect, it } from 'vitest'
import {
  prioritiesLineOf,
  prioritiesOfWeek,
  recordOf,
  chainedProgress,
  countsInProgress,
  fourWeekChange,
  personalWeekSets,
  repsAtWeightBest,
  stagnationOf,
  stallAdvice,
  totalBest,
  weekSetsLevel,
  withWeekPriorities,
  type ProgressMark,
} from '@nexus/types'

// Mel, 2026-10-17 — the coach's points 3, 4 and 5 (@nexus/types
// training-insights.ts), shared by the phone and the PC.

const marks = (...rows: Array<[string, number]>): ProgressMark[] =>
  rows.map(([date, value], index) => ({ workoutId: `w${index}`, date, value }))

describe('recordOf', () => {
  it('finds a session beating every earlier one, with the best it beat', () => {
    const series = marks(['2026-10-01', 80], ['2026-10-05', 84], ['2026-10-08', 82], ['2026-10-12', 86])
    expect(recordOf(series, 'w3')).toEqual({ value: 86, previous: 84 })
    expect(recordOf(series, 'w2')).toBeNull()
    // Equal is not a record; the very first session is not one either.
    expect(recordOf(marks(['2026-10-01', 80], ['2026-10-05', 80]), 'w1')).toBeNull()
    expect(recordOf(series, 'w0')).toBeNull()
    expect(recordOf(series, 'unknown')).toBeNull()
  })

  it('takes a pace lower as better', () => {
    const paces = marks(['2026-10-01', 330], ['2026-10-05', 320])
    expect(recordOf(paces, 'w1', true)).toEqual({ value: 320, previous: 330 })
    expect(recordOf(paces, 'w1')).toBeNull()
  })
})

describe('stagnationOf', () => {
  it('sees four sessions over three weeks without a new best', () => {
    const series = marks(
      ['2026-09-01', 70],
      ['2026-09-10', 80],
      ['2026-09-15', 79],
      ['2026-09-20', 80],
      ['2026-09-26', 78],
      ['2026-10-02', 79],
    )
    expect(stagnationOf(series)).toEqual({ since: '2026-09-10', best: 80, sessions: 4, days: 22 })
  })

  it('leaves a short dip alone', () => {
    // Four sessions after the best, but in ten days.
    expect(
      stagnationOf(
        marks(['2026-10-01', 80], ['2026-10-03', 79], ['2026-10-05', 78], ['2026-10-08', 79], ['2026-10-11', 80]),
      ),
    ).toBeNull()
    // Three weeks, but three sessions only.
    expect(
      stagnationOf(
        marks(['2026-09-01', 70], ['2026-09-10', 80], ['2026-09-20', 79], ['2026-09-25', 78], ['2026-10-05', 79]),
      ),
    ).toBeNull()
    // Still progressing.
    expect(
      stagnationOf(
        marks(['2026-09-01', 70], ['2026-09-10', 72], ['2026-09-20', 74], ['2026-09-25', 76], ['2026-10-05', 78]),
      ),
    ).toBeNull()
  })
})

it('weekSetsLevel places a week against 10 to 20 sets', () => {
  expect([weekSetsLevel(4), weekSetsLevel(10), weekSetsLevel(20), weekSetsLevel(20.5)]).toEqual([
    'under',
    'in',
    'in',
    'over',
  ])
})

describe('personalWeekSets (Mel, 2026-10-21)', () => {
  const calm = { balanceKcal: 0, soreness: [] }

  it('keeps 10 to 20 without a reason to move', () => {
    expect(personalWeekSets(calm)).toEqual({ low: 10, high: 20, reasons: [] })
    expect(personalWeekSets({ balanceKcal: null, soreness: [1] })).toEqual({ low: 10, high: 20, reasons: [] })
  })

  it('lowers the top in a deficit, after hard soreness and on a stall, never under 12', () => {
    const tired = personalWeekSets({ balanceKcal: -520, soreness: [2, 3] }, 'stall')
    expect(tired.high).toBe(12)
    expect(tired.reasons).toEqual([
      "déficit d'environ 500 kcal/j : tu récupères moins",
      'courbatures fortes cette semaine',
      'ses exercices stagnent',
    ])
    expect(personalWeekSets({ balanceKcal: -299, soreness: [1, 2] }).high).toBe(20)
  })

  it('raises the top when the muscle progresses, and the level follows the target', () => {
    const target = personalWeekSets({ balanceKcal: -400, soreness: [] }, 'progress')
    expect(target.high).toBe(20)
    expect(personalWeekSets(calm, 'progress').high).toBe(24)
    expect(weekSetsLevel(23, personalWeekSets(calm, 'progress'))).toBe('in')
  })
})

describe('week priorities', () => {
  const thisWeek = { week: '2026-10-12', items: ['Cercle 6', 'Sport 3 fois'] }
  const nextWeek = { week: '2026-10-19', items: ['Finir le dossier'] }

  it('keeps the week before when the next one is written, not when the same week is edited', () => {
    const saturday = withWeekPriorities({ weekPriorities: thisWeek }, nextWeek)
    expect(saturday).toEqual({ weekPriorities: nextWeek, previousWeekPriorities: thisWeek })
    // Edited again on Sunday: this week's still kept.
    const sunday = withWeekPriorities(saturday, { ...nextWeek, items: ['Finir le dossier', 'Lire'] })
    expect(sunday.previousWeekPriorities).toEqual(thisWeek)
    // Rewritten for this week (before Saturday): nothing older to keep.
    expect(withWeekPriorities({ weekPriorities: thisWeek }, { ...thisWeek, items: ['Autre'] })).toEqual({
      weekPriorities: { ...thisWeek, items: ['Autre'] },
      previousWeekPriorities: null,
    })
    expect(prioritiesOfWeek(sunday, '2026-10-12')).toEqual(thisWeek.items)
    expect(prioritiesOfWeek(sunday, '2026-10-19')).toEqual(['Finir le dossier', 'Lire'])
    expect(prioritiesOfWeek(sunday, '2026-10-05')).toEqual([])
    expect(prioritiesOfWeek(null, '2026-10-12')).toEqual([])
  })

  it('writes the Sunday review lines, nothing without priorities', () => {
    const line = prioritiesLineOf('Mel', thisWeek.items, ['Appeler le cercle'], nextWeek.items)!
    expect(line).toContain("Priorités que Mel s'était fixées pour cette semaine (Cap) : 1. Cercle 6 ; 2. Sport 3 fois.")
    expect(line).toContain('Tâches faites cette semaine : Appeler le cercle.')
    expect(line).toContain('Priorités déjà fixées pour la semaine prochaine : Finir le dossier.')
    expect(prioritiesLineOf('Mel', [], ['Appeler le cercle'], [])).toBeNull()
  })
})

describe('victories, progress and stall advice (Mel, 2026-10-21)', () => {
  const lift = (weightKg: number, reps: number) => ({ weightKg, reps, durationSec: null })
  const hold = (durationSec: number) => ({ weightKg: null, reps: null, durationSec })

  it('finds more reps at a weight (or heavier) than ever before', () => {
    const earlier = [[lift(30, 12), lift(30, 11)], [lift(32, 8)]]
    expect(repsAtWeightBest([lift(30, 14), lift(30, 12)], earlier)).toEqual({ weightKg: 30, reps: 14, previous: 12 })
    // 9 reps at 32 kg beats the 8 there; the heaviest one is kept.
    expect(repsAtWeightBest([lift(30, 13), lift(32, 9)], earlier)).toEqual({ weightKg: 32, reps: 9, previous: 8 })
    expect(repsAtWeightBest([lift(30, 12)], earlier)).toBeNull()
    // Heavier than ever: a weight record, not a reps one; no history: nothing.
    expect(repsAtWeightBest([lift(35, 5)], earlier)).toBeNull()
    expect(repsAtWeightBest([lift(30, 14)], [])).toBeNull()
  })

  it('finds a total of reps or time over every earlier session', () => {
    const reps = (...values: number[]) => values.map((value) => lift(0, value))
    expect(totalBest('reps', reps(12, 13, 14), [reps(11, 13, 14), reps(10, 11, 12)])).toEqual({
      total: 39,
      previous: 38,
    })
    expect(totalBest('reps', reps(12, 13), [reps(11, 13, 14)])).toBeNull()
    expect(totalBest('duration', [hold(40), hold(45)], [[hold(40), hold(40)]])).toEqual({ total: 85, previous: 80 })
  })

  it('reads a stall in a deficit as holding on', () => {
    expect(stallAdvice(-450)).toContain('déficit')
    expect(stallAdvice(-100)).toContain('variante')
    expect(stallAdvice(null)).toContain('variante')
  })

  it('chains each exercise against its own last session, an added exercise moving nothing', () => {
    const mark = (exerciseId: string, value: number, lowerIsBetter = false) => ({ exerciseId, value, lowerIsBetter })
    const levels = chainedProgress([
      { id: 's1', routine: 'haut', marks: [mark('row', 40), mark('dips', 10)] },
      { id: 's2', routine: 'haut', marks: [mark('row', 44), mark('dips', 10), mark('curl', 20)] },
      { id: 'c1', routine: 'core', marks: [mark('plank', 60)] },
      // curl new in s2: compared from s3 on; a pace is better lower.
      { id: 's3', routine: 'haut', marks: [mark('row', 44), mark('curl', 22), mark('run', 300, true)] },
      { id: 's4', routine: 'haut', marks: [mark('run', 270, true), mark('row', 440)] },
    ])
    expect(levels.get('s1')).toBe(0)
    expect(levels.get('s2')).toBeCloseTo(5) // row +10 %, dips 0 → +5
    expect(levels.get('c1')).toBe(0)
    expect(levels.get('s3')).toBeCloseTo(10) // row 0, curl +10 → +5 more
    // run 300 → 270 s/km: +11,1 %; row ×10 (a slip) capped at +15.
    expect(levels.get('s4')).toBeCloseTo(10 + (300 / 270 - 1 + 0.15) * 50)
  })

  it('leaves warming up and skills out of the performances', () => {
    expect(countsInProgress('Échauffement')).toBe(false)
    expect(countsInProgress('Handstand')).toBe(false)
    expect(countsInProgress('Pike push-ups')).toBe(true)
  })

  it('compares the last 4 weeks with the 4 before', () => {
    const points = [
      { date: '2026-09-01', value: 100 },
      { date: '2026-09-10', value: 110 },
      { date: '2026-10-01', value: 120 },
      { date: '2026-10-20', value: 112 },
    ]
    expect(fourWeekChange(points, '2026-10-21')).toBeCloseTo((116 / 105 - 1) * 100)
    expect(fourWeekChange(points.slice(2), '2026-10-21')).toBeNull()
  })
})
