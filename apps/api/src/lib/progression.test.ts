import { describe, expect, it } from 'vitest'
import type { WorkoutSet } from '@nexus/types'
import { buildProgress, metricFor } from './progression.js'

const DONE = '2026-09-23T10:00:00.000Z'
let nextId = 0

function set(fields: Partial<WorkoutSet>): WorkoutSet {
  nextId += 1
  return {
    id: `set-${nextId}`,
    position: 0,
    reps: null,
    weightKg: null,
    durationSec: null,
    distanceM: null,
    elevationM: null,
    rpe: null,
    completedAt: DONE,
    ...fields,
  }
}

function session(
  workoutId: string,
  date: string,
  sets: WorkoutSet[],
  createdAt = `${date}T08:00:00.000Z`,
) {
  return { workoutId, date, createdAt, sets }
}

describe('metricFor', () => {
  it.each([
    ['WEIGHT_REPS', 'E1RM_KG'],
    ['BODYWEIGHT_REPS', 'MAX_REPS'],
    ['DURATION', 'MAX_DURATION_SEC'],
    ['DISTANCE', 'BEST_PACE_SEC_PER_KM'],
  ] as const)('%s -> %s', (trackingType, metric) => {
    expect(metricFor(trackingType)).toBe(metric)
  })
})

describe('buildProgress', () => {
  it('WEIGHT_REPS: best Epley e1RM per session, exact weight for a single rep', () => {
    const points = buildProgress('WEIGHT_REPS', [
      session('w1', '2026-09-01', [set({ reps: 8, weightKg: 80 }), set({ reps: 5, weightKg: 90 })]),
      session('w2', '2026-09-08', [set({ reps: 1, weightKg: 110 })]),
    ])
    expect(points.map((p) => p.workoutId)).toEqual(['w1', 'w2'])
    // 8 × 80 -> 101.33, 5 × 90 -> 105: the heavier set wins.
    expect(points[0]!.value).toBeCloseTo(105, 5)
    expect(points[0]!.bestSet.weightKg).toBe(90)
    expect(points[1]!.value).toBe(110)
  })

  it('WEIGHT_REPS: ignores 0-rep attempts and sets without a positive load', () => {
    const points = buildProgress('WEIGHT_REPS', [
      session('w1', '2026-09-01', [
        set({ reps: 0, weightKg: 140 }),
        set({ reps: 10, weightKg: null }),
        set({ reps: 5, weightKg: 60 }),
      ]),
      session('w2', '2026-09-02', [set({ reps: 0, weightKg: 150 }), set({ reps: 8, weightKg: 0 })]),
    ])
    expect(points).toHaveLength(1)
    expect(points[0]!.workoutId).toBe('w1')
    expect(points[0]!.value).toBeCloseTo(70, 5)
  })

  it('ignores planned (uncompleted) sets entirely', () => {
    const points = buildProgress('WEIGHT_REPS', [
      session('w1', '2026-09-01', [
        set({ reps: 5, weightKg: 200, completedAt: null }),
        set({ reps: 5, weightKg: 60 }),
      ]),
      session('w2', '2026-09-02', [set({ reps: 5, weightKg: 100, completedAt: null })]),
    ])
    expect(points).toHaveLength(1)
    expect(points[0]!.bestSet.weightKg).toBe(60)
  })

  it('BODYWEIGHT_REPS: max reps, ties broken by the heavier load, assistance ranking below none', () => {
    const [point] = buildProgress('BODYWEIGHT_REPS', [
      session('w1', '2026-09-01', [
        set({ reps: 10, weightKg: -20 }),
        set({ reps: 10 }),
        set({ reps: 10, weightKg: 5 }),
        set({ reps: 9, weightKg: 20 }),
      ]),
    ])
    expect(point!.value).toBe(10)
    expect(point!.bestSet.weightKg).toBe(5)

    const [assisted] = buildProgress('BODYWEIGHT_REPS', [
      session('w2', '2026-09-02', [set({ reps: 6, weightKg: -20 }), set({ reps: 6 })]),
    ])
    expect(assisted!.bestSet.weightKg).toBeNull()
  })

  it('BODYWEIGHT_REPS: ignores sets below one rep', () => {
    expect(
      buildProgress('BODYWEIGHT_REPS', [session('w1', '2026-09-01', [set({ reps: 0 })])]),
    ).toEqual([])
  })

  it('DURATION: longest hold', () => {
    const [point] = buildProgress('DURATION', [
      session('w1', '2026-09-01', [
        set({ durationSec: 45 }),
        set({ durationSec: 60 }),
        set({ durationSec: null }),
      ]),
    ])
    expect(point!.value).toBe(60)
  })

  it('DISTANCE: fastest pace wins (lower is better), incomplete sets ignored', () => {
    const [point] = buildProgress('DISTANCE', [
      session('w1', '2026-09-01', [
        set({ distanceM: 5000, durationSec: 1620 }), // 324 s/km
        set({ distanceM: 1000, durationSec: 270 }), // 270 s/km
        set({ distanceM: 3000 }),
      ]),
    ])
    expect(point!.value).toBeCloseTo(270, 5)
    expect(point!.bestSet.distanceM).toBe(1000)
  })

  it('merges an exercise done twice in one workout into a single point with the overall best', () => {
    const points = buildProgress('WEIGHT_REPS', [
      session('w1', '2026-09-01', [set({ reps: 5, weightKg: 100 })]),
      session('w1', '2026-09-01', [set({ reps: 5, weightKg: 110 })]),
    ])
    expect(points).toHaveLength(1)
    expect(points[0]!.bestSet.weightKg).toBe(110)
  })

  it('orders points by date, then by creation time for same-day sessions', () => {
    const points = buildProgress('DURATION', [
      session('late', '2026-09-02', [set({ durationSec: 30 })], '2026-09-02T18:00:00.000Z'),
      session('early', '2026-09-02', [set({ durationSec: 30 })], '2026-09-02T07:00:00.000Z'),
      session('first', '2026-08-30', [set({ durationSec: 30 })]),
    ])
    expect(points.map((p) => p.workoutId)).toEqual(['first', 'early', 'late'])
  })

  it('WEIGHT_REPS: caps Epley at 12 reps so a light high-rep set cannot beat a heavy one', () => {
    const [point] = buildProgress('WEIGHT_REPS', [
      session('w1', '2026-09-01', [
        set({ reps: 100, weightKg: 20 }),
        set({ reps: 5, weightKg: 60 }),
      ]),
    ])
    expect(point!.bestSet.weightKg).toBe(60)
    expect(point!.value).toBeCloseTo(70, 5)
    const [capped] = buildProgress('WEIGHT_REPS', [
      session('w2', '2026-09-02', [set({ reps: 20, weightKg: 50 })]),
    ])
    expect(capped!.value).toBeCloseTo(50 * (1 + 12 / 30), 5)
  })

  it('ignores non-positive durations for holds and pace', () => {
    expect(
      buildProgress('DURATION', [session('w1', '2026-09-01', [set({ durationSec: 0 })])]),
    ).toEqual([])
    const [point] = buildProgress('DISTANCE', [
      session('w1', '2026-09-01', [
        set({ distanceM: 5000, durationSec: 0 }),
        set({ distanceM: 5000, durationSec: 1500 }),
      ]),
    ])
    expect(point!.value).toBeCloseTo(300, 5)
  })

  it('DURATION: at equal hold time the heavier load is the best set', () => {
    const [point] = buildProgress('DURATION', [
      session('w1', '2026-09-01', [
        set({ durationSec: 30 }),
        set({ durationSec: 30, weightKg: 10 }),
      ]),
    ])
    expect(point!.bestSet.weightKg).toBe(10)
  })

  it('DISTANCE: at equal pace the longer effort is the best set', () => {
    const [point] = buildProgress('DISTANCE', [
      session('w1', '2026-09-01', [
        set({ distanceM: 1000, durationSec: 300 }),
        set({ distanceM: 10000, durationSec: 3000 }),
      ]),
    ])
    expect(point!.bestSet.distanceM).toBe(10000)
  })

  it('orders same-instant sessions deterministically', () => {
    const at = '2026-09-02T07:00:00.000Z'
    const points = buildProgress('DURATION', [
      session('b', '2026-09-02', [set({ durationSec: 30 })], at),
      session('a', '2026-09-02', [set({ durationSec: 30 })], at),
    ])
    expect(points.map((p) => p.workoutId)).toEqual(['a', 'b'])
  })
})
