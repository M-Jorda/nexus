import { sessionNetKcal } from '@nexus/types'
import { describe, expect, it } from 'vitest'

const session = {
  date: '2026-11-10',
  startedAt: '2026-11-10T18:00:00.000Z',
  endedAt: '2026-11-10T19:00:00.000Z',
  avgHeartRate: null,
  maxHeartRate: null,
  exercises: [
    {
      name: 'Squat',
      trackingType: 'WEIGHT_REPS',
      sets: [{ completed: true, distanceM: null, durationSec: null }],
    },
  ],
}
const context = {
  weighIns: [
    { date: '2026-11-01', weightKg: 80 },
    { date: '2026-12-01', weightKg: 70 },
  ],
  activity: [],
  dateOfBirth: null,
}

describe('sessionNetKcal', () => {
  it('uses the weight of the session day, not today', () => {
    // 1 h of lifting at 5 MET, resting one removed: 4 × 80 kg.
    expect(sessionNetKcal(session, context)).toBe(320)
  })

  it('falls back to the first weigh-in for an older session', () => {
    expect(sessionNetKcal({ ...session, date: '2026-10-01' }, context)).toBe(320)
  })

  it('says nothing without a weigh-in or a completed set', () => {
    expect(sessionNetKcal(session, { ...context, weighIns: [] })).toBeNull()
    expect(sessionNetKcal({ ...session, exercises: [] }, context)).toBeNull()
  })
})
