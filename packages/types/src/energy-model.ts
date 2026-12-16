// Story 13.1 — daily energy balance and estimated weight. Pure functions (no
// DB, no clock) so every rule is unit-tested. Energy in kcal, weight in kg,
// dates as "YYYY-MM-DD" calendar keys.

// ~7700 kcal per kg of body weight change (the usual adipose-tissue figure).
export const KCAL_PER_KG = 7700
// Displayed weight trend: a per-DAY exponential moving average (α 0.1 per
// day, so a weigh-in after a gap of g days moves it by 1 − 0.9^g) — water
// swings of 1–2 kg a day mostly cancel out, sparse weigh-ins still count.
const TREND_ALPHA = 0.1
// Recalibration fits a straight line through the window's weigh-ins (an
// average is biased by its own lag on a steady loss/gain); at least this many.
const MIN_CALIBRATION_WEIGH_INS = 3
// Longest session counted from its start/end times (one closed the next
// morning must not add a night of "workout").
const MAX_SESSION_HOURS = 4
// Recalibration window and its data requirements.
const CALIBRATION_DAYS = 28
const MIN_CALIBRATION_SPAN_DAYS = 14
const MIN_LOGGED_INTAKE_SHARE = 0.8
// The learned expenditure may correct the formula by ±25% at most.
const MIN_FACTOR = 0.75
const MAX_FACTOR = 1.25
// Mel, 2026-09-27: the watch's active calories ran 3–5× what walking costs
// (882 kcal for a 10 000-step, 85-minute walk the Compendium puts at ~300
// net), so the day's movement comes from its steps instead: stride ≈ 0.415 ×
// height, net walking cost ≈ 0.5 kcal/kg/km (ACSM walking equation, level
// ground), which agreed with the Compendium within 7% on that walk.
const STRIDE_PER_HEIGHT = 0.415
export const WALKING_NET_KCAL_PER_KG_KM = 0.5
// Mel, 2026-09-30 — climbing, on top of the steps: ACSM's vertical cost,
// 1.8 mL O2 per kg per metre ≈ 0.009 kcal (5 kcal per litre).
export const CLIMB_NET_KCAL_PER_KG_M = 0.009
// Resting × this with steps: thermic effect of food (~10%) plus the movement
// steps don't see (standing, fidgeting). Without steps, the usual sedentary 1.2.
const WITH_STEPS_FACTOR = 1.15
const SEDENTARY_FACTOR = 1.2
// Mel, 2026-10-04 — a past day whose logged calories stay under this share
// of the resting metabolism was very likely half-logged (meals forgotten):
// it counts as not logged (no recalibration, balanced in the projection)
// unless Mel says it was complete.
export const INCOMPLETE_INTAKE_SHARE = 0.6

type EnergySex = 'male' | 'female' | 'unknown'

interface EnergyProfile {
  heightCm: number
  sex: EnergySex
  dateOfBirth: string
  // Mel's own resting metabolism (kcal/day): replaces the formula, and the
  // weigh-ins no longer recalibrate on their own — the Sunday review proposes
  // corrections instead (2026-10-04).
  bmrKcal?: number | null
}

export interface DayInput {
  date: string
  // Sum of the day's meal entries; null when nothing was logged that day.
  intakeKcal: number | null
  // The day's step count (Health Connect); null or 0 when unknown.
  steps?: number | null
  // Active calories from the watch (Health Connect); null when unknown.
  // Shown for reference only — never counted (see STRIDE_PER_HEIGHT).
  activeKcal: number | null
  // Total calories from the watch, when it publishes no active figure.
  totalKcal?: number | null
  // Net cost of the day's workouts (above resting).
  workoutKcal: number
  // The part of workoutKcal walked or run, at the walking rate: the steps
  // already count it (workoutOnFootKcal).
  workoutOnFootKcal?: number
  // Metres climbed that day (the watch); added to the steps' cost.
  elevationM?: number | null
  // The day's weigh-in, if any.
  measuredWeightKg: number | null
  // Today, still being logged: shown, never projected.
  partial?: boolean
  // Mel's word on a logged day: true complete, false incomplete; absent: the
  // INCOMPLETE_INTAKE_SHARE rule.
  intakeComplete?: boolean | null
}

interface DayEstimate {
  date: string
  intakeKcal: number | null
  bmrKcal: number
  activityKcal: number
  activitySource: 'steps' | 'workouts' | 'none'
  // What the watch claims the day's activity cost, for reference; null
  // without a usable figure.
  watchKcal: number | null
  // Formula expenditure × the learned calibration factor.
  tdeeKcal: number
  measuredWeightKg: number | null
  trendWeightKg: number
  // Trend before the last weigh-in, the fitted weight on it, then projected
  // from the energy balance.
  estimatedWeightKg: number
  projected: boolean
  partial: boolean
  // A logged day counted as not logged (see INCOMPLETE_INTAKE_SHARE).
  incomplete: boolean
}

interface EnergyEstimate {
  days: DayEstimate[]
  calibration: {
    // Applied to the formula expenditure (1 when not learned yet).
    factor: number
    basis: 'weigh-ins' | 'formula'
    // Mean recalibrated expenditure over the window, when learned.
    learnedTdeeKcal: number | null
    reason: string | null
    // Mel, 2026-10-10 — « les estimations de poids ne sont jamais bonnes,
    // quasiment toujours plus lourdes que prévu »: the factor the estimated
    // weight runs on. The learned one; with a metabolism set by hand (factor
    // 1), what the weigh-ins say all the same — the curve follows the scale,
    // the goals and the metabolism stay Mel's (the Sunday review proposes).
    projectionFactor: number
    // Mel, 2026-11-02: the pace the weigh-ins draw (kg per week, null with too
    // few of them).
    weeklyChangeKg: number | null
  }
}

// Free-text profile value → formula variant ("homme", "H", "male", ...).
export function parseSex(value: string | null | undefined): EnergySex {
  const text = (value ?? '').trim().toLowerCase()
  if (/^(h|m|homme|male|masculin|man)\b/.test(text)) {
    return 'male'
  }
  if (/^(f|femme|female|féminin|feminin|woman)\b/.test(text)) {
    return 'female'
  }
  return 'unknown'
}

export function ageOn(dateOfBirth: string, date: string): number {
  const [by, bm, bd] = dateOfBirth.slice(0, 10).split('-').map(Number) as [number, number, number]
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0)
}

// Mifflin-St Jeor resting expenditure; "unknown" sex averages both variants.
export function restingKcal(profile: EnergyProfile, weightKg: number, date: string): number {
  if (profile.bmrKcal != null && profile.bmrKcal > 0) return profile.bmrKcal
  const offset = profile.sex === 'male' ? 5 : profile.sex === 'female' ? -161 : -78
  return 10 * weightKg + 6.25 * profile.heightCm - 5 * ageOn(profile.dateOfBirth, date) + offset
}

// Net cost of walking `steps` (above resting).
export function stepsNetKcal(steps: number, heightCm: number, weightKg: number): number {
  const km = (steps * STRIDE_PER_HEIGHT * heightCm) / 100_000
  return km * WALKING_NET_KCAL_PER_KG_KM * weightKg
}

// What the watch claims the day's activity cost. A total below the resting
// expenditure means a partial day (watch off, today): not a usable figure.
function watchKcal(bmr: number, day: DayInput): number | null {
  if (day.activeKcal !== null) return day.activeKcal
  return day.totalKcal != null && day.totalKcal >= bmr ? day.totalKcal - bmr : null
}

// Formula expenditure for one day. With steps: resting × 1.15, the steps'
// walking cost, and the workouts minus what the steps already measured of
// them. Without: a sedentary 1.2 factor plus the workouts' net cost.
function formulaDay(
  bmr: number,
  day: DayInput,
  heightCm: number,
  weightKg: number,
): { tdee: number; activity: number; source: DayEstimate['activitySource'] } {
  if (day.steps != null && day.steps > 0) {
    const workouts = Math.max(0, day.workoutKcal - (day.workoutOnFootKcal ?? 0))
    const climb = Math.max(0, day.elevationM ?? 0) * CLIMB_NET_KCAL_PER_KG_M * weightKg
    const activity = stepsNetKcal(day.steps, heightCm, weightKg) + climb + workouts
    return { tdee: bmr * WITH_STEPS_FACTOR + activity, activity, source: 'steps' }
  }
  return {
    tdee: bmr * SEDENTARY_FACTOR + day.workoutKcal,
    activity: day.workoutKcal,
    source: day.workoutKcal > 0 ? 'workouts' : 'none',
  }
}

const round1 = (value: number) => Math.round(value * 10) / 10

// `days` must be consecutive calendar days, oldest first.
export function estimateEnergy(profile: EnergyProfile, days: DayInput[]): EnergyEstimate {
  const firstWeight = days.find((day) => day.measuredWeightKg !== null)?.measuredWeightKg ?? null
  if (firstWeight === null) {
    return {
      days: [],
      calibration: {
        factor: 1,
        basis: 'formula',
        learnedTdeeKcal: null,
        reason: 'Aucune pesée sur la période.',
        projectionFactor: 1,
        weeklyChangeKg: null,
      },
    }
  }

  // Pass 1: displayed trend and formula expenditure per day.
  let trend = firstWeight
  let daysSinceWeighIn = 0
  const base = days.map((day) => {
    daysSinceWeighIn += 1
    if (day.measuredWeightKg !== null) {
      trend += (1 - Math.pow(1 - TREND_ALPHA, daysSinceWeighIn)) * (day.measuredWeightKg - trend)
      daysSinceWeighIn = 0
    }
    const bmr = restingKcal(profile, trend, day.date)
    const incomplete =
      day.intakeKcal !== null &&
      !day.partial &&
      (day.intakeComplete === false ||
        (day.intakeComplete !== true && day.intakeKcal < INCOMPLETE_INTAKE_SHARE * bmr))
    return {
      // The rest of the model reads a half-logged day as not logged.
      day: incomplete ? { ...day, intakeKcal: null } : day,
      loggedKcal: day.intakeKcal,
      incomplete,
      trend,
      bmr,
      watch: watchKcal(bmr, day),
      ...formulaDay(bmr, day, profile.heightCm, trend),
    }
  })

  // Pass 2: least-squares line through the weigh-ins of the window ending at
  // the last one → the real rate of change. Mel, 2026-11-02 — « il ne prend
  // pas en compte le poids du jour »: the estimate starts from the last
  // weigh-in itself; replaying 29 evenings, the next morning came out as close
  // as from the fitted line (0,36 kg off on average for both).
  const lastWeighIn = base.map((entry) => entry.day.measuredWeightKg !== null).lastIndexOf(true)
  const windowStart = Math.max(0, lastWeighIn - CALIBRATION_DAYS + 1)
  const points = base
    .map((entry, index) => ({ index, weight: entry.day.measuredWeightKg }))
    .filter(
      (point): point is { index: number; weight: number } =>
        point.index >= windowStart && point.weight !== null,
    )
  let slope = 0
  const anchor = base[lastWeighIn]!.day.measuredWeightKg!
  if (points.length >= MIN_CALIBRATION_WEIGH_INS) {
    const meanX = points.reduce((sum, p) => sum + p.index, 0) / points.length
    const meanY = points.reduce((sum, p) => sum + p.weight, 0) / points.length
    const sxx = points.reduce((sum, p) => sum + (p.index - meanX) ** 2, 0)
    slope =
      sxx > 0 ? points.reduce((sum, p) => sum + (p.index - meanX) * (p.weight - meanY), 0) / sxx : 0
  }

  // Recalibration over exactly the days the line spans.
  const firstPoint = points[0]?.index ?? lastWeighIn
  const span = lastWeighIn - firstPoint
  const period = base.slice(firstPoint, lastWeighIn + 1)
  const logged = period.filter((entry) => entry.day.intakeKcal !== null && !entry.day.partial)
  let factor = 1
  let learnedTdeeKcal: number | null = null
  let reason: string | null = null
  // What the weigh-ins say the expenditure is, when there is enough to read.
  let observedFactor: number | null = null
  if (points.length < MIN_CALIBRATION_WEIGH_INS || span < MIN_CALIBRATION_SPAN_DAYS) {
    reason = `Recalage avec au moins ${MIN_CALIBRATION_WEIGH_INS} pesées sur ${MIN_CALIBRATION_SPAN_DAYS} jours.`
  } else if (logged.length < MIN_LOGGED_INTAKE_SHARE * period.length) {
    reason = 'Recalage quand les repas sont saisis au moins 4 jours sur 5.'
  } else {
    const meanIntake =
      logged.reduce((sum, entry) => sum + (entry.day.intakeKcal ?? 0), 0) / logged.length
    const observed = meanIntake - slope * KCAL_PER_KG
    const meanFormula = period.reduce((sum, entry) => sum + entry.tdee, 0) / period.length
    observedFactor = Math.min(MAX_FACTOR, Math.max(MIN_FACTOR, observed / meanFormula))
  }
  if (profile.bmrKcal != null && profile.bmrKcal > 0) {
    reason = 'Métabolisme saisi dans tes objectifs : le bilan du dimanche propose les corrections.'
  } else if (observedFactor !== null) {
    factor = observedFactor
    learnedTdeeKcal = Math.round(
      (period.reduce((sum, entry) => sum + entry.tdee, 0) / period.length) * factor,
    )
  }
  const projectionFactor = observedFactor ?? factor

  // Pass 3: estimated weight — the trend before the last weigh-in, that
  // weigh-in on its day, then the energy balance at the expenditure the scale saw
  // (projectionFactor). A day with no meal logged, or today still being
  // logged, counts as balanced (never as a fast). Mel, 2026-10-21 — « ce
  // matin ou demain ? »: a day's estimate is its MORNING weight, each day
  // adding the day before's balance (the weigh-in day's too), never its own.
  let projectedWeight = anchor
  const result = base.map((entry, index) => {
    const tdee = entry.tdee * factor
    const projected = index > lastWeighIn
    const before = base[index - 1]
    if (projected && before && before.day.intakeKcal !== null && !before.day.partial) {
      projectedWeight += (before.day.intakeKcal - before.tdee * projectionFactor) / KCAL_PER_KG
    }
    return {
      date: entry.day.date,
      intakeKcal: entry.loggedKcal,
      bmrKcal: Math.round(entry.bmr),
      activityKcal: Math.round(entry.activity),
      activitySource: entry.source,
      watchKcal: entry.watch === null ? null : Math.round(entry.watch),
      tdeeKcal: Math.round(tdee),
      measuredWeightKg: entry.day.measuredWeightKg,
      trendWeightKg: round1(entry.trend),
      estimatedWeightKg: round1(
        index < lastWeighIn ? entry.trend : index === lastWeighIn ? anchor : projectedWeight,
      ),
      projected,
      partial: entry.day.partial === true,
      incomplete: entry.incomplete,
    }
  })

  return {
    days: result,
    calibration: {
      factor: Math.round(factor * 1000) / 1000,
      basis: learnedTdeeKcal !== null ? 'weigh-ins' : 'formula',
      learnedTdeeKcal,
      reason,
      projectionFactor: Math.round(projectionFactor * 1000) / 1000,
      weeklyChangeKg:
        points.length >= MIN_CALIBRATION_WEIGH_INS && span >= MIN_CALIBRATION_SPAN_DAYS
          ? Math.round(slope * 7 * 100) / 100
          : null,
    },
  }
}

// The watch's heart rate during a session (Health Connect), with what reads
// it: the resting heart rate around that day and Mel's age.
export interface SessionHeartRateForEnergy {
  avgBpm: number
  maxBpm: number
  restingBpm: number
  age: number
}

// Mel, 2026-09-28 — a session's intensity from the watch's heart rate: the
// average's share of the heart-rate reserve (Karvonen; maximum from Tanaka,
// 208 − 0.7 × age, or the session's own peak when higher) read on ACSM's
// table (Garber 2011: 30 % ≈ 2 MET, 40 % ≈ 3, 60 % ≈ 6, 90 % ≈ 8.7), then
// kept within what the Compendium measured for resistance training
// (3.5–6 MET): lifting raises the heart rate more than the oxygen it costs,
// so the heart rate only places the session in that range, never beyond.
const RESERVE_TO_MET: ReadonlyArray<readonly [number, number]> = [
  [0.3, 2],
  [0.4, 3],
  [0.6, 6],
  [0.9, 8.7],
]
export const MIN_SESSION_MET = 3.5
export const MAX_SESSION_MET = 6

export function sessionMetFromHeartRate(heartRate: SessionHeartRateForEnergy): number | null {
  const maxBpm = Math.max(208 - 0.7 * heartRate.age, heartRate.maxBpm)
  if (maxBpm <= heartRate.restingBpm) {
    return null
  }
  const reserve = (heartRate.avgBpm - heartRate.restingBpm) / (maxBpm - heartRate.restingBpm)
  let met = RESERVE_TO_MET[0]![1]
  for (let index = 1; index < RESERVE_TO_MET.length; index += 1) {
    const [lowReserve, lowMet] = RESERVE_TO_MET[index - 1]!
    const [highReserve, highMet] = RESERVE_TO_MET[index]!
    if (reserve >= lowReserve) {
      met =
        lowMet +
        (Math.min(reserve, highReserve) - lowReserve) *
          ((highMet - lowMet) / (highReserve - lowReserve))
    }
  }
  return Math.min(MAX_SESSION_MET, Math.max(MIN_SESSION_MET, met))
}

// Net cost (above resting) of one workout. Cardio from distance (running ≈
// 1 kcal/kg/km, cycling ≈ 0.3), the rest from the session's duration at a
// MET — from the watch's heart rate when it has one, else fixed (strength 5,
// bodyweight/holds 4) — minus the resting MET already counted in the
// resting expenditure.
interface WorkoutForEnergy {
  startedAt: string | null
  endedAt: string | null
  // Without it (no watch, too few readings), the fixed MET below.
  heartRate?: SessionHeartRateForEnergy | null
  exercises: Array<{
    name: string
    trackingType: 'WEIGHT_REPS' | 'BODYWEIGHT_REPS' | 'DURATION' | 'DISTANCE'
    sets: Array<{ completed: boolean; distanceM: number | null; durationSec: number | null }>
  }>
}

const CYCLING = /v[ée]lo|bike|cycl|spinning/i
const MINUTES_PER_SET = 3

export function workoutNetKcal(workout: WorkoutForEnergy, weightKg: number): number {
  let cardioKcal = 0
  let cardioSec = 0
  let otherSets = 0
  let strength = false
  for (const exercise of workout.exercises) {
    for (const set of exercise.sets) {
      if (!set.completed) {
        continue
      }
      if (exercise.trackingType === 'DISTANCE') {
        const km = (set.distanceM ?? 0) / 1000
        cardioKcal += km * weightKg * (CYCLING.test(exercise.name) ? 0.3 : 1.0)
        cardioSec += set.durationSec ?? 0
      } else {
        otherSets += 1
        strength ||= exercise.trackingType === 'WEIGHT_REPS'
      }
    }
  }
  if (otherSets === 0) {
    return Math.round(cardioKcal)
  }
  const sessionHours =
    workout.startedAt && workout.endedAt
      ? Math.min(
          MAX_SESSION_HOURS,
          Math.max(
            0,
            (Date.parse(workout.endedAt) - Date.parse(workout.startedAt)) / 3_600_000 -
              cardioSec / 3600,
          ),
        )
      : (otherSets * MINUTES_PER_SET) / 60
  const measured = workout.heartRate ? sessionMetFromHeartRate(workout.heartRate) : null
  const netMet = (measured ?? (strength ? 5 : 4)) - 1
  return Math.round(cardioKcal + netMet * weightKg * sessionHours)
}

// The part of a workout the day's steps already count: distance covered on
// foot (not cycling) at the walking rate — a run keeps only its extra cost
// over walking (≈ 1 − 0.5 kcal/kg/km) on top of the steps.
export function workoutOnFootKcal(workout: WorkoutForEnergy, weightKg: number): number {
  let km = 0
  for (const exercise of workout.exercises) {
    if (exercise.trackingType !== 'DISTANCE' || CYCLING.test(exercise.name)) {
      continue
    }
    for (const set of exercise.sets) {
      if (set.completed) km += (set.distanceM ?? 0) / 1000
    }
  }
  return Math.round(km * WALKING_NET_KCAL_PER_KG_KM * weightKg)
}

// Mel, 2026-09-30 — a workout the watch recorded on its own (a walk, a run,
// a ride). Distance first, at the rates above (a walk or a hike costs what
// the steps already count; a run about twice that; cycling 0.3 kcal/kg/km).
// Without a distance (a pool, a treadmill without it, anything else), its
// duration at a MET read from the heart-rate reserve — ACSM's table, not
// limited to lifting's range — or a typical one for the kind.
export type WatchSessionKindForEnergy = 'walk' | 'run' | 'bike' | 'hike' | 'swim' | 'other'

export interface WatchSessionForEnergy {
  kind: WatchSessionKindForEnergy
  distanceM: number | null
  durationSec: number
  heartRate?: SessionHeartRateForEnergy | null
  // The steps the watch counted during it (null: not published).
  steps?: number | null
}

const SESSION_KCAL_PER_KG_KM: Partial<Record<WatchSessionKindForEnergy, number>> = {
  walk: WALKING_NET_KCAL_PER_KG_KM,
  hike: WALKING_NET_KCAL_PER_KG_KM,
  run: 1.0,
  bike: 0.3,
}
const TYPICAL_MET: Record<WatchSessionKindForEnergy, number> = {
  walk: 3.5,
  hike: 6,
  run: 9,
  bike: 7,
  swim: 7,
  other: 5,
}
// Pace assumed on foot without a distance (km/h).
const ON_FOOT_KMH: Partial<Record<WatchSessionKindForEnergy, number>> = { walk: 5, hike: 4, run: 10 }

export function cardioMetFromHeartRate(heartRate: SessionHeartRateForEnergy): number | null {
  const maxBpm = Math.max(208 - 0.7 * heartRate.age, heartRate.maxBpm)
  if (maxBpm <= heartRate.restingBpm) return null
  const reserve = (heartRate.avgBpm - heartRate.restingBpm) / (maxBpm - heartRate.restingBpm)
  let met = RESERVE_TO_MET[0]![1]
  for (let index = 1; index < RESERVE_TO_MET.length; index += 1) {
    const [lowReserve, lowMet] = RESERVE_TO_MET[index - 1]!
    const [highReserve, highMet] = RESERVE_TO_MET[index]!
    if (reserve >= lowReserve) {
      met = lowMet + (Math.min(reserve, highReserve) - lowReserve) * ((highMet - lowMet) / (highReserve - lowReserve))
    }
  }
  return met
}

function sessionKm(session: WatchSessionForEnergy): number {
  if (session.distanceM != null && session.distanceM > 0) return session.distanceM / 1000
  return ((ON_FOOT_KMH[session.kind] ?? 0) * Math.min(MAX_SESSION_HOURS, session.durationSec / 3600))
}

export function watchSessionNetKcal(session: WatchSessionForEnergy, weightKg: number): number {
  const perKm = SESSION_KCAL_PER_KG_KM[session.kind]
  if (perKm !== undefined && session.distanceM != null && session.distanceM > 0) {
    return Math.round((session.distanceM / 1000) * perKm * weightKg)
  }
  const hours = Math.min(MAX_SESSION_HOURS, Math.max(0, session.durationSec / 3600))
  const met = (session.heartRate ? cardioMetFromHeartRate(session.heartRate) : null) ?? TYPICAL_MET[session.kind]
  return Math.round(Math.max(0, met - 1) * weightKg * hours)
}

// What the day's steps already count of it. Its own steps, when the watch
// gives them: exactly what they added to the day (Mel, 2026-11-06 — a run's
// steps, read at a walking stride, made ~3.2 km of a 5.5 km run while the
// walking cost of all 5.5 km came off: the run counted short). Else its
// distance on foot at the walking rate (a walk entirely, a run half; a ride or
// a swim nothing).
export function watchSessionOnFootKcal(
  session: WatchSessionForEnergy,
  weightKg: number,
  heightCm?: number | null,
): number {
  if (ON_FOOT_KMH[session.kind] === undefined) return 0
  if (session.steps != null && session.steps > 0 && heightCm) {
    return Math.round(stepsNetKcal(session.steps, heightCm, weightKg))
  }
  return Math.round(sessionKm(session) * WALKING_NET_KCAL_PER_KG_KM * weightKg)
}
