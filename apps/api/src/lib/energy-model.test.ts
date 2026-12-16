import { describe, expect, it } from 'vitest'
import {
  ageOn,
  type DayInput,
  estimateEnergy,
  KCAL_PER_KG,
  parseSex,
  restingKcal,
  sessionMetFromHeartRate,
  stepsNetKcal,
  workoutNetKcal,
  workoutOnFootKcal,
  CLIMB_NET_KCAL_PER_KG_M,
  watchSessionNetKcal,
  watchSessionOnFootKcal,
} from './energy-model.js'

const PROFILE = { heightCm: 180, sex: 'male' as const, dateOfBirth: '1990-06-15' }

function days(count: number, make: (index: number) => Partial<DayInput>): DayInput[] {
  const start = Date.UTC(2026, 6, 1)
  return Array.from({ length: count }, (_, index) => ({
    date: new Date(start + index * 86_400_000).toISOString().slice(0, 10),
    intakeKcal: null,
    activeKcal: null,
    workoutKcal: 0,
    measuredWeightKg: null,
    ...make(index),
  }))
}

describe('energy-model basics', () => {
  it('reads free-text sex values', () => {
    expect(parseSex('Homme')).toBe('male')
    expect(parseSex('F')).toBe('female')
    expect(parseSex('femme')).toBe('female')
    expect(parseSex('')).toBe('unknown')
    expect(parseSex(null)).toBe('unknown')
  })

  it('computes the age on a given day and Mifflin-St Jeor', () => {
    expect(ageOn('1990-06-15', '2026-06-14')).toBe(35)
    expect(ageOn('1990-06-15', '2026-06-15')).toBe(36)
    // 10×80 + 6.25×180 − 5×36 + 5
    expect(restingKcal(PROFILE, 80, '2026-07-01')).toBe(1750)
  })
})

describe('estimateEnergy', () => {
  it('needs a weigh-in', () => {
    const result = estimateEnergy(
      PROFILE,
      days(5, () => ({ intakeKcal: 2000 })),
    )
    expect(result.days).toEqual([])
    expect(result.calibration.reason).toMatch(/pesée/)
  })

  it('counts the steps at the walking cost; the watch calories are reported, never counted', () => {
    const result = estimateEnergy(
      PROFILE,
      days(1, () => ({ measuredWeightKg: 80, steps: 10_000, activeKcal: 900 })),
    )
    // 10 000 × 0.415 × 1.80 m = 7.47 km × 0.5 × 80 kg.
    const walk = stepsNetKcal(10_000, 180, 80)
    expect(walk).toBeCloseTo(298.8, 1)
    expect(result.days[0]).toMatchObject({
      activitySource: 'steps',
      activityKcal: Math.round(walk),
      watchKcal: 900,
      tdeeKcal: Math.round(1750 * 1.15 + walk),
    })
  })

  it('falls back to the sedentary factor and the workouts without steps', () => {
    const result = estimateEnergy(
      PROFILE,
      days(2, (i) =>
        i === 0 ? { measuredWeightKg: 80, activeKcal: 500 } : { steps: 0, workoutKcal: 300 },
      ),
    )
    expect(result.days[0]).toMatchObject({
      activitySource: 'none',
      activityKcal: 0,
      watchKcal: 500,
      tdeeKcal: 1750 * 1.2,
    })
    // 0 steps is a watch that didn't sync, not a day in bed.
    expect(result.days[1]).toMatchObject({
      activitySource: 'workouts',
      activityKcal: 300,
      watchKcal: null,
    })
  })

  it('reports the active part of a watch that only publishes total calories; a partial total is none', () => {
    const result = estimateEnergy(
      PROFILE,
      days(2, (i) => ({ measuredWeightKg: 80, totalKcal: i === 0 ? 2450 : 900 })),
    )
    // 2450 − 1750 resting.
    expect(result.days[0]!.watchKcal).toBe(700)
    // Below resting: the watch was off part of the day.
    expect(result.days[1]!.watchKcal).toBeNull()
  })

  it('adds the workouts minus what the steps already measured of them', () => {
    // A 5 km run: 400 kcal net, of which 5 × 0.5 × 80 = 200 walked-equivalent
    // is already in the steps; a strength session is all extra.
    const result = estimateEnergy(
      PROFILE,
      days(1, () => ({
        measuredWeightKg: 80,
        steps: 10_000,
        workoutKcal: 400 + 320,
        workoutOnFootKcal: 200,
      })),
    )
    expect(result.days[0]!.activityKcal).toBe(Math.round(stepsNetKcal(10_000, 180, 80) + 520))
  })

  it("puts Mel's 10 925-step day (watch: 882 kcal active) near the Compendium", () => {
    const mel = { heightCm: 169, sex: 'male' as const, dateOfBirth: '1991-12-10' }
    const result = estimateEnergy(
      mel,
      days(1, () => ({
        date: '2026-09-27',
        measuredWeightKg: 79.55,
        steps: 10_925,
        activeKcal: 882,
      })),
    )
    // Resting 1687 × 1.15 + ≈305 for the steps, instead of 1687 × 1.1 + 882.
    expect(result.days[0]!.bmrKcal).toBe(1687)
    expect(result.days[0]!.activityKcal).toBe(305)
    expect(result.days[0]!.tdeeKcal).toBe(2245)
    expect(result.days[0]!.watchKcal).toBe(882)
  })

  it('never projects today while it is being logged', () => {
    const result = estimateEnergy(
      PROFILE,
      days(2, (i) => (i === 0 ? { measuredWeightKg: 80 } : { intakeKcal: 400, partial: true })),
    )
    expect(result.days[1]).toMatchObject({ projected: true, partial: true, estimatedWeightKg: 80 })
  })

  it('projects the weight after the last weigh-in from the balance; unlogged days stay flat', () => {
    const input = days(4, (i) =>
      // A real fast must be confirmed: under 60 % of the metabolism a day reads
      // as half-logged otherwise (2026-10-04).
      i === 0 ? { measuredWeightKg: 80 } : i === 1 ? { intakeKcal: 0, intakeComplete: true } : {},
    )
    // With a single weigh-in the projection starts from the scale itself.
    const result = estimateEnergy(PROFILE, input)
    const tdee = result.days[1]!.tdeeKcal
    expect(result.days[1]!.projected).toBe(true)
    // A day's estimate is its morning (Mel, 2026-10-21): the fast of day 1
    // shows on day 2's morning, −tdee/7700 kg.
    expect(result.days[1]!.estimatedWeightKg).toBe(80)
    expect(result.days[2]!.estimatedWeightKg).toBeCloseTo(80 - tdee / KCAL_PER_KG, 1)
    // No meal logged on day 2: unchanged.
    expect(result.days[3]!.estimatedWeightKg).toBe(result.days[2]!.estimatedWeightKg)
    expect(result.calibration.basis).toBe('formula')
  })

  it('learns the real expenditure from the weigh-in trend vs intake (and clamps it)', () => {
    // Formula expenditure ≈ 1.2 × 1750 = 2100. Eating 2600 a day while the
    // weight stays flat means the real expenditure is ~2600.
    const input = days(28, (i) => ({
      intakeKcal: 2600,
      measuredWeightKg: i % 7 === 0 || i === 27 ? 80 : null,
    }))
    const result = estimateEnergy(PROFILE, input)
    expect(result.calibration.basis).toBe('weigh-ins')
    expect(result.calibration.factor).toBeCloseTo(2600 / 2100, 2)
    expect(result.calibration.learnedTdeeKcal).toBeGreaterThan(2550)

    // An impossible ratio is clamped to +25%.
    const extreme = estimateEnergy(
      PROFILE,
      days(28, (i) => ({
        intakeKcal: 5000,
        measuredWeightKg: i % 7 === 0 || i === 27 ? 80 : null,
      })),
    )
    expect(extreme.calibration.factor).toBe(1.25)
  })

  it('does not recalibrate without enough logged meals', () => {
    const input = days(28, (i) => ({
      intakeKcal: i % 2 === 0 ? 2400 : null,
      measuredWeightKg: i % 7 === 0 || i === 27 ? 80 : null,
    }))
    const result = estimateEnergy(PROFILE, input)
    expect(result.calibration.basis).toBe('formula')
    expect(result.calibration.reason).toMatch(/repas/)
  })
})

describe('incomplete days and a set metabolism (Mel, 2026-10-04)', () => {
  // The flat-weight month above: 2600 a day, formula ≈ 2100.
  const month = (patch: (index: number) => Partial<DayInput> = () => ({})) =>
    days(28, (i) => ({
      intakeKcal: 2600,
      measuredWeightKg: i % 7 === 0 || i === 27 ? 80 : null,
      ...patch(i),
    }))

  it('counts a half-logged day as not logged, unless Mel says it was complete', () => {
    // Day 10: 600 kcal (< 60 % of the ~1750 metabolism) — meals forgotten.
    const result = estimateEnergy(
      PROFILE,
      month((i) => (i === 10 ? { intakeKcal: 600 } : {})),
    )
    expect(result.days[10]).toMatchObject({ incomplete: true, intakeKcal: 600 })
    expect(result.days[11]!.incomplete).toBe(false)
    // Not read as a day of fasting: the learned expenditure is the month's.
    expect(result.calibration.factor).toBeCloseTo(2600 / 2100, 2)

    const fast = estimateEnergy(
      PROFILE,
      month((i) => (i === 10 ? { intakeKcal: 600, intakeComplete: true } : {})),
    )
    expect(fast.days[10]!.incomplete).toBe(false)
    expect(fast.calibration.factor).toBeLessThan(result.calibration.factor)

    const forgot = estimateEnergy(
      PROFILE,
      month((i) => (i === 12 ? { intakeComplete: false } : {})),
    )
    expect(forgot.days[12]!.incomplete).toBe(true)
  })

  it('is balanced in the projection, never a fast', () => {
    const input = days(3, (i) =>
      i === 0 ? { measuredWeightKg: 80 } : i === 1 ? { intakeKcal: 300 } : {},
    )
    expect(estimateEnergy(PROFILE, input).days[1]).toMatchObject({
      incomplete: true,
      estimatedWeightKg: 80,
    })
  })

  it("uses Mel's own metabolism and leaves the corrections to the Sunday review", () => {
    const result = estimateEnergy({ ...PROFILE, bmrKcal: 1900 }, month())
    expect(result.days[5]!.bmrKcal).toBe(1900)
    expect(result.calibration).toMatchObject({ factor: 1, basis: 'formula', learnedTdeeKcal: null })
    expect(result.calibration.reason).toMatch(/dimanche/)
  })

  it('with a set metabolism, the estimated weight still follows the scale (Mel, 2026-10-10)', () => {
    // Formula 1.2 × 1750 = 2100 eaten each day, yet +1 kg in 27 days: the
    // scale says ~1815 a day. The goals keep 1750; the curve keeps climbing.
    const input = days(35, (i) => ({
      intakeKcal: 2100,
      measuredWeightKg: i <= 27 && (i % 7 === 0 || i === 27) ? 80 + i / 27 : null,
    }))
    const result = estimateEnergy({ ...PROFILE, bmrKcal: 1750 }, input)
    expect(result.calibration).toMatchObject({ factor: 1, learnedTdeeKcal: null })
    expect(result.calibration.projectionFactor).toBeCloseTo((2100 - 7700 / 27) / 2100, 2)
    expect(result.days[34]!.estimatedWeightKg).toBeGreaterThan(
      result.days[27]!.estimatedWeightKg + 0.2,
    )
    expect(result.days[34]!.tdeeKcal).toBe(result.days[28]!.tdeeKcal)
  })
})

describe('workoutNetKcal', () => {
  it('counts running by distance, cycling at a lower rate, strength by duration (net of rest)', () => {
    const run = {
      name: 'Course',
      trackingType: 'DISTANCE' as const,
      sets: [{ completed: true, distanceM: 5000, durationSec: 1500 }],
    }
    const bike = {
      name: 'Vélo',
      trackingType: 'DISTANCE' as const,
      sets: [{ completed: true, distanceM: 10000, durationSec: 1800 }],
    }
    expect(workoutNetKcal({ startedAt: null, endedAt: null, exercises: [run] }, 80)).toBe(400)
    expect(workoutNetKcal({ startedAt: null, endedAt: null, exercises: [bike] }, 80)).toBe(240)
    // The steps already count the run at the walking rate, never the ride.
    expect(workoutOnFootKcal({ startedAt: null, endedAt: null, exercises: [run, bike] }, 80)).toBe(
      200,
    )

    const bench = {
      name: 'Développé couché',
      trackingType: 'WEIGHT_REPS' as const,
      sets: [
        { completed: true, distanceM: null, durationSec: null },
        { completed: false, distanceM: null, durationSec: null },
      ],
    }
    // One hour session: (5 − 1) × 80 × 1.
    expect(
      workoutNetKcal(
        { startedAt: '2026-07-01T10:00:00Z', endedAt: '2026-07-01T11:00:00Z', exercises: [bench] },
        80,
      ),
    ).toBe(320)
  })
})

describe('session intensity from the heart rate', () => {
  // Tanaka at 70: 159 bpm, raised to the session's 160 peak → reserve 100 bpm.
  const at = (avgBpm: number) =>
    sessionMetFromHeartRate({ avgBpm, maxBpm: 160, restingBpm: 60, age: 70 })

  it("reads the reserve on ACSM's table, within the Compendium's resistance range", () => {
    expect(at(110)).toBeCloseTo(4.5)
    expect(at(115)).toBeCloseTo(5.25)
    // Light (20 % → 2 MET) and very hard (90 % → 8.7): kept to 3.5–6.
    expect(at(80)).toBe(3.5)
    expect(at(150)).toBe(6)
  })

  it('gives nothing when the maximum is not above resting', () => {
    expect(sessionMetFromHeartRate({ avgBpm: 90, maxBpm: 90, restingBpm: 200, age: 30 })).toBeNull()
  })

  it('weighs a strength session with it, and keeps the fixed MET without it', () => {
    const bench = {
      name: 'Développé couché',
      trackingType: 'WEIGHT_REPS' as const,
      sets: [{ completed: true, distanceM: null, durationSec: null }],
    }
    const hour = {
      startedAt: '2026-07-01T10:00:00Z',
      endedAt: '2026-07-01T11:00:00Z',
      exercises: [bench],
    }
    // (4.5 − 1) × 80 × 1.
    expect(
      workoutNetKcal(
        { ...hour, heartRate: { avgBpm: 110, maxBpm: 160, restingBpm: 60, age: 70 } },
        80,
      ),
    ).toBe(280)
    // A session like Mel's on 2026-09-28 (109 average, 149 peak, resting
    // 73): light for the heart → the Compendium's 3.5 floor.
    expect(
      workoutNetKcal(
        { ...hour, heartRate: { avgBpm: 109, maxBpm: 149, restingBpm: 73, age: 36 } },
        80,
      ),
    ).toBe(200)
    expect(workoutNetKcal({ ...hour, heartRate: null }, 80)).toBe(320)
  })
})

describe('recalibration on a steady loss (weekly weigh-ins)', () => {
  // −0.5 kg a week, weighed every 7 days, eating 2000 kcal a day: the real
  // expenditure is 2000 + 0.5 × 7700 / 7 ≈ 2550.
  const input = days(29, (i) => ({
    intakeKcal: 2000,
    measuredWeightKg: i % 7 === 0 ? 80 - (0.5 * i) / 7 : null,
  }))
  const result = estimateEnergy(PROFILE, input)

  it('learns the real expenditure without the lag of a moving average', () => {
    expect(result.calibration.basis).toBe('weigh-ins')
    expect(result.calibration.learnedTdeeKcal).toBeGreaterThan(2500)
    expect(result.calibration.learnedTdeeKcal).toBeLessThan(2600)
  })

  it('anchors the estimate on the last weigh-in, not a lagging trend', () => {
    const lastWeighIn = result.days[28]!
    expect(lastWeighIn.measuredWeightKg).toBe(78)
    expect(lastWeighIn.estimatedWeightKg).toBeCloseTo(78, 1)
  })
})

describe('workout duration cap', () => {
  it('counts at most 4 hours for a session closed hours later', () => {
    const bench = {
      name: 'Squat',
      trackingType: 'WEIGHT_REPS' as const,
      sets: [{ completed: true, distanceM: null, durationSec: null }],
    }
    expect(
      workoutNetKcal(
        { startedAt: '2026-07-01T18:00:00Z', endedAt: '2026-07-02T08:00:00Z', exercises: [bench] },
        80,
      ),
    ).toBe(4 * 4 * 80)
  })
})

describe('the watch data (Mel, 2026-09-30)', () => {
  const profile = { heightCm: 180, sex: 'male' as const, dateOfBirth: '1995-01-01' }
  const base: DayInput = {
    date: '2026-09-30',
    intakeKcal: null,
    steps: 10_000,
    activeKcal: null,
    workoutKcal: 0,
    measuredWeightKg: 80,
  }

  it('adds the metres climbed to the steps, at 0.009 kcal/kg/m', () => {
    expect(CLIMB_NET_KCAL_PER_KG_M).toBe(0.009)
    const flat = estimateEnergy(profile, [base]).days[0]!
    const hilly = estimateEnergy(profile, [{ ...base, elevationM: 100 }]).days[0]!
    expect(hilly.activityKcal - flat.activityKcal).toBeCloseTo(100 * 0.009 * 80, 0)
  })

  it("costs the watch's own workouts: a walk is the steps, a run twice, a ride apart", () => {
    const walk = { kind: 'walk' as const, distanceM: 5_000, durationSec: 3_600 }
    const run = { kind: 'run' as const, distanceM: 10_000, durationSec: 3_000 }
    const ride = { kind: 'bike' as const, distanceM: 20_000, durationSec: 3_600 }
    expect(watchSessionNetKcal(walk, 80)).toBe(watchSessionOnFootKcal(walk, 80))
    expect(watchSessionNetKcal(run, 80)).toBe(800)
    expect(watchSessionOnFootKcal(run, 80)).toBe(400)
    expect(watchSessionNetKcal(ride, 80)).toBe(480)
    expect(watchSessionOnFootKcal(ride, 80)).toBe(0)
  })

  // Mel, 2026-11-06 — a 5.5 km run of 4 399 steps: the steps read at a walking
  // stride made ~3.2 km, while the walking cost of all 5.5 km came off.
  it("takes off exactly what the session's own steps added to the day", () => {
    const run = { kind: 'run' as const, distanceM: 5_497, durationSec: 2_340, steps: 4_399 }
    expect(watchSessionOnFootKcal(run, 80, 180)).toBe(Math.round(stepsNetKcal(4_399, 180, 80)))
    expect(watchSessionOnFootKcal(run, 80, 180)).toBeLessThan(watchSessionOnFootKcal(run, 80))
    // The day: its steps (the run's among them) + the run − the run's steps
    // = the other steps + the whole run.
    const day = { date: '2026-11-05', intakeKcal: null, activeKcal: null, measuredWeightKg: 80 }
    const withRun = estimateEnergy(PROFILE, [
      {
        ...day,
        steps: 10_000,
        workoutKcal: watchSessionNetKcal(run, 80),
        workoutOnFootKcal: watchSessionOnFootKcal(run, 80, 180),
      },
    ]).days[0]!
    const otherSteps = stepsNetKcal(10_000 - 4_399, 180, 80)
    expect(withRun.activityKcal).toBeCloseTo(otherSteps + watchSessionNetKcal(run, 80), -0.3)
    // Without its steps: as before, by the distance.
    expect(watchSessionOnFootKcal({ ...run, steps: null }, 80, 180)).toBe(
      watchSessionOnFootKcal(run, 80),
    )
  })

  it('without a distance: the heart rate, else a typical effort for the kind', () => {
    const swim = { kind: 'swim' as const, distanceM: null, durationSec: 3_600 }
    expect(watchSessionNetKcal(swim, 80)).toBe(480)
    const easy = watchSessionNetKcal(
      { ...swim, heartRate: { avgBpm: 100, maxBpm: 120, restingBpm: 60, age: 30 } },
      80,
    )
    expect(easy).toBeLessThan(480)
    // A treadmill run without distance: its steps count ~10 km/h at the walking rate.
    expect(watchSessionOnFootKcal({ kind: 'run', distanceM: null, durationSec: 1_800 }, 80)).toBe(
      200,
    )
  })
})
