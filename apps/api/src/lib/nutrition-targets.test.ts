import { describe, expect, it } from 'vitest'
import { targetsOn, withTargetsChange, type NutritionTargets } from '@nexus/types'

const A: NutritionTargets = { calories: 1242, protein: 108, carbs: 98, fat: 50 }
const B: NutritionTargets = { calories: 1442, protein: 108, carbs: 148, fat: 50 }
const C: NutritionTargets = { calories: 1342, protein: 108, carbs: 123, fat: 50 }

describe('withTargetsChange', () => {
  it('keeps the goal left behind until the day before the change', () => {
    expect(withTargetsChange([], A, B, '2026-12-03')).toEqual([{ until: '2026-12-02', targets: A }])
  })

  it('crosses a month', () => {
    expect(withTargetsChange(undefined, A, B, '2026-12-01')).toEqual([{ until: '2026-11-30', targets: A }])
  })

  it('changed again the same day: the goal of the day before stays the one kept', () => {
    const once = withTargetsChange([], A, B, '2026-12-03')
    expect(withTargetsChange(once, B, C, '2026-12-03')).toEqual(once)
  })

  it('keeps nothing without a previous goal or for the same goal', () => {
    expect(withTargetsChange([], null, B, '2026-12-03')).toEqual([])
    expect(withTargetsChange([], A, { ...A }, '2026-12-03')).toEqual([])
  })
})

describe('targetsOn', () => {
  const profile = {
    nutritionTargets: C,
    personalInfo: {
      targetsHistory: [
        { until: '2026-11-30', targets: A },
        { until: '2026-12-02', targets: B },
      ],
    } as never,
  }

  it('gives each day the goal it had', () => {
    expect(targetsOn(profile, '2026-11-15')).toEqual(A)
    expect(targetsOn(profile, '2026-11-30')).toEqual(A)
    expect(targetsOn(profile, '2026-12-01')).toEqual(B)
    expect(targetsOn(profile, '2026-12-03')).toEqual(C)
  })

  it('without a history, the current goal', () => {
    expect(targetsOn({ nutritionTargets: A, personalInfo: null }, '2020-01-01')).toEqual(A)
    expect(targetsOn(null, '2026-12-03')).toBeNull()
  })
})
