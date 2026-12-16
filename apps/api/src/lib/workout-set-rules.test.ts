import { describe, expect, it } from 'vitest'
import { validateSetForTrackingType } from './workout-set-rules.js'

const DONE = '2026-09-23T10:00:00.000Z'

describe('validateSetForTrackingType', () => {
  it.each([
    ['WEIGHT_REPS', { reps: 8, weightKg: 80, rpe: 8, completedAt: DONE }],
    ['WEIGHT_REPS', { reps: 12, weightKg: 0, completedAt: DONE }],
    ['BODYWEIGHT_REPS', { reps: 10, completedAt: DONE }],
    ['BODYWEIGHT_REPS', { reps: 8, weightKg: 10, completedAt: DONE }],
    ['BODYWEIGHT_REPS', { reps: 6, weightKg: -20, completedAt: DONE }],
    ['DURATION', { durationSec: 45, completedAt: DONE }],
    ['DURATION', { durationSec: 20, weightKg: 10, completedAt: DONE }],
    ['DURATION', { durationSec: 20, weightKg: -15, completedAt: DONE }],
    ['DISTANCE', { distanceM: 5_000, durationSec: 1_620, elevationM: 120, completedAt: DONE }],
    ['DISTANCE', { distanceM: 20_000, durationSec: 3_600, rpe: 6, completedAt: DONE }],
  ] as const)('accepts a valid completed %s set %j', (trackingType, set) => {
    expect(validateSetForTrackingType(set, trackingType)).toBeNull()
  })

  it.each([
    ['WEIGHT_REPS', {}],
    ['WEIGHT_REPS', { weightKg: 80 }],
    ['BODYWEIGHT_REPS', { reps: null }],
    ['DURATION', {}],
    ['DISTANCE', { distanceM: 5_000 }],
    ['DISTANCE', { durationSec: 1_620, completedAt: null }],
  ] as const)(
    'accepts a planned (uncompleted) %s set with missing metrics %j',
    (trackingType, set) => {
      expect(validateSetForTrackingType(set, trackingType)).toBeNull()
    },
  )

  // Mel, 2026-09-29: every metric is accepted on every type, planned or done.
  const METRICS = ['reps', 'weightKg', 'durationSec', 'distanceM', 'elevationM', 'rpe'] as const
  const BASE = {
    WEIGHT_REPS: { reps: 5 },
    BODYWEIGHT_REPS: { reps: 5 },
    DURATION: { durationSec: 30 },
    DISTANCE: { distanceM: 1000, durationSec: 300 },
  } as const
  const extra = (Object.keys(BASE) as Array<keyof typeof BASE>).flatMap((type) =>
    METRICS.flatMap((metric) => [[type, metric, DONE] as const, [type, metric, null] as const]),
  )
  it.each(extra)('accepts %s with an extra %s (completedAt %s)', (type, metric, completedAt) => {
    expect(validateSetForTrackingType({ ...BASE[type], [metric]: 1, completedAt }, type)).toBeNull()
  })

  it.each([
    ['WEIGHT_REPS', { reps: 8, weightKg: -10 }],
    ['WEIGHT_REPS', { reps: 8, weightKg: -10, completedAt: DONE }],
  ] as const)('rejects a negative load on %s even when planned %j', (trackingType, set) => {
    expect(validateSetForTrackingType(set, trackingType)).toContain('weightKg')
  })

  it('rejects a negative load outside bodyweight/duration exercises', () => {
    expect(
      validateSetForTrackingType({ reps: 8, weightKg: -10, completedAt: DONE }, 'WEIGHT_REPS'),
    ).toContain('weightKg')
  })

  it.each(['WEIGHT_REPS', 'BODYWEIGHT_REPS', 'DURATION', 'DISTANCE'] as const)(
    'rejects a completed %s set without any value',
    (trackingType) => {
      expect(validateSetForTrackingType({ rpe: 8, completedAt: DONE }, trackingType)).toContain('at least one value')
    },
  )

  it.each([
    ['WEIGHT_REPS', { durationSec: 30, completedAt: DONE }],
    ['BODYWEIGHT_REPS', { durationSec: 30, completedAt: DONE }],
    ['DURATION', { reps: 30, completedAt: DONE }],
    ['DISTANCE', { distanceM: 5_000, completedAt: DONE }],
  ] as const)('accepts a completed %s set with any one value %j', (trackingType, set) => {
    expect(validateSetForTrackingType(set, trackingType)).toBeNull()
  })

  // Story 30.2
  it('asks no value of a set checked in a warm-up or stretches, one elsewhere', () => {
    for (const section of ['warmup', 'stretch']) {
      expect(validateSetForTrackingType({ completedAt: DONE }, 'WEIGHT_REPS', section)).toBeNull()
    }
    for (const section of [null, 'skill', 'finisher']) {
      expect(validateSetForTrackingType({ completedAt: DONE }, 'WEIGHT_REPS', section)).toContain('at least one value')
    }
    expect(validateSetForTrackingType({ holdSec: 12, completedAt: DONE }, 'WEIGHT_REPS', 'skill')).toBeNull()
  })

  it('treats null metrics the same as absent ones', () => {
    expect(
      validateSetForTrackingType(
        { reps: 8, weightKg: 80, distanceM: null, durationSec: null, completedAt: DONE },
        'WEIGHT_REPS',
      ),
    ).toBeNull()
  })
})
