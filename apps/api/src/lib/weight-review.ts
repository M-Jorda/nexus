import {
  addDays,
  KCAL_PER_KG,
  type EnergyDay,
  type WeightReviewFinding,
  type WeightReviewWeek,
} from '@nexus/types'

// Mel, 2026-10-04 — the Sunday review: the metabolism or activity figures
// may be off, or meals missing. Week by week, the weight change the logged
// calories predicted (against the formula's expenditure, no recalibration)
// vs the one the scale saw; a gap that holds over several weeks says which
// figure to look at. Pure: unit-tested, the service adds the data and words.

export const REVIEW_WEEKS = 6
// A week speaks with this many fully logged days and weigh-ins.
const MIN_LOGGED_DAYS = 4
const MIN_WEIGH_INS = 3
// The weigh-ins around a week: 3 days on each side, so a day of water weighs
// less on the slope.
const WEIGH_IN_MARGIN = 3
// A finding needs this many recent readable weeks, most of them agreeing,
// beyond this gap (below it, water and rounding).
const MIN_READABLE_WEEKS = 3
const AGREEING_WEEKS = 3
const MIN_GAP_KCAL = 150
// The gap follows the activity when they correlate this much and the
// activity really varied from week to week.
const ACTIVITY_CORRELATION = 0.7
const MIN_ACTIVITY_SPREAD_KCAL = 80
// Weekend meals logged lighter than weekdays by this much, or too few days
// logged: meals are likely missing.
const WEEKEND_SHARE = 0.85
const MIN_LOGGED_SHARE = 0.85
// A proposed metabolism moves at most this much per review.
const MAX_BMR_STEP = 300

export interface WeightReviewAnalysis {
  weeks: WeightReviewWeek[]
  finding: WeightReviewFinding
  meanGapKcalPerDay: number | null
  proposal: { kind: 'bmr'; fromKcal: number; toKcal: number } | null
}

const round = (value: number, step: number) => Math.round(value / step) * step

function slopePerDay(points: Array<{ x: number; y: number }>): number | null {
  if (points.length < MIN_WEIGH_INS) return null
  const mx = points.reduce((sum, p) => sum + p.x, 0) / points.length
  const my = points.reduce((sum, p) => sum + p.y, 0) / points.length
  const sxx = points.reduce((sum, p) => sum + (p.x - mx) ** 2, 0)
  if (sxx === 0) return null
  return points.reduce((sum, p) => sum + (p.x - mx) * (p.y - my), 0) / sxx
}

function correlation(xs: number[], ys: number[]): number {
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length
  const my = ys.reduce((a, b) => a + b, 0) / ys.length
  const sxy = xs.reduce((sum, x, i) => sum + (x - mx) * (ys[i]! - my), 0)
  const sxx = xs.reduce((sum, x) => sum + (x - mx) ** 2, 0)
  const syy = ys.reduce((sum, y) => sum + (y - my) ** 2, 0)
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0
}

// `days`: the estimate's days (oldest first) covering the weeks and 3 days
// after the last; `factor`: the recalibration applied to tdeeKcal (undone
// here); `weekEnd`: the Sunday the review covers up to.
export function analyzeWeeks(
  days: readonly EnergyDay[],
  factor: number,
  weekEnd: string,
): WeightReviewAnalysis {
  const byDate = new Map(days.map((day) => [day.date, day]))
  const dayIndex = (key: string) => Date.parse(`${key}T00:00:00Z`) / 86_400_000
  const weeks: WeightReviewWeek[] = []
  const weekendShares: Array<{ weekday: number[]; weekend: number[] }> = []
  let loggedTotal = 0
  for (let w = REVIEW_WEEKS - 1; w >= 0; w -= 1) {
    const weekStart = addDays(weekEnd, -6 - 7 * w)
    const keys = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
    const logged = keys
      .map((key) => byDate.get(key))
      .filter(
        (day): day is EnergyDay =>
          day !== undefined && day.intakeKcal !== null && !day.incomplete && !day.partial,
      )
    loggedTotal += logged.length
    const weekday = logged.filter((day) => new Date(`${day.date}T00:00:00Z`).getUTCDay() % 6 !== 0)
    const weekend = logged.filter((day) => new Date(`${day.date}T00:00:00Z`).getUTCDay() % 6 === 0)
    weekendShares.push({
      weekday: weekday.map((d) => d.intakeKcal!),
      weekend: weekend.map((d) => d.intakeKcal!),
    })
    const activityDays = keys
      .map((key) => byDate.get(key))
      .filter((day): day is EnergyDay => day !== undefined)
    const activityKcal = activityDays.length
      ? activityDays.reduce((sum, day) => sum + day.activityKcal, 0) / activityDays.length
      : 0
    const predictedKg =
      logged.length >= MIN_LOGGED_DAYS
        ? ((logged.reduce((sum, day) => sum + day.intakeKcal! - day.tdeeKcal / factor, 0) /
            logged.length) *
            7) /
          KCAL_PER_KG
        : null
    const from = addDays(weekStart, -WEIGH_IN_MARGIN)
    const to = addDays(weekStart, 6 + WEIGH_IN_MARGIN)
    const points = days
      .filter((day) => day.date >= from && day.date <= to && day.measuredWeightKg !== null)
      .map((day) => ({ x: dayIndex(day.date), y: day.measuredWeightKg! }))
    const slope = slopePerDay(points)
    const observedKg = slope === null ? null : slope * 7
    weeks.push({
      weekStart,
      loggedDays: logged.length,
      predictedKg: predictedKg === null ? null : round(predictedKg, 0.01),
      observedKg: observedKg === null ? null : round(observedKg, 0.01),
      gapKcalPerDay:
        predictedKg !== null && observedKg !== null
          ? Math.round(((predictedKg - observedKg) * KCAL_PER_KG) / 7)
          : null,
      activityKcal: Math.round(activityKcal),
    })
  }

  const readable = weeks.filter((week) => week.gapKcalPerDay !== null)
  if (readable.length < MIN_READABLE_WEEKS) {
    return { weeks, finding: 'not-enough-data', meanGapKcalPerDay: null, proposal: null }
  }
  const recent = readable.slice(-4)
  const gaps = recent.map((week) => week.gapKcalPerDay!)
  const positive = gaps.filter((gap) => gap > 0).length
  const sign = positive >= gaps.length - positive ? 1 : -1
  const agreeing = gaps.filter((gap) => Math.sign(gap) === sign)
  const meanGap = Math.round(agreeing.reduce((a, b) => a + b, 0) / agreeing.length)
  if (agreeing.length < AGREEING_WEEKS || Math.abs(meanGap) < MIN_GAP_KCAL) {
    return { weeks, finding: 'none', meanGapKcalPerDay: meanGap, proposal: null }
  }

  // Which figure: the activity, the logging, else the metabolism.
  const activities = recent.map((week) => week.activityKcal)
  const spread = Math.max(...activities) - Math.min(...activities)
  if (recent.length >= 4 && spread >= MIN_ACTIVITY_SPREAD_KCAL) {
    const r = correlation(activities, gaps)
    if (Math.abs(r) >= ACTIVITY_CORRELATION) {
      return { weeks, finding: 'activity', meanGapKcalPerDay: meanGap, proposal: null }
    }
  }
  if (sign < 0) {
    const weekday = weekendShares.flatMap((week) => week.weekday)
    const weekend = weekendShares.flatMap((week) => week.weekend)
    const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
    const lightWeekends =
      weekday.length > 0 && weekend.length > 0 && mean(weekend) < WEEKEND_SHARE * mean(weekday)
    if (lightWeekends || loggedTotal < MIN_LOGGED_SHARE * REVIEW_WEEKS * 7) {
      return { weeks, finding: 'logging', meanGapKcalPerDay: meanGap, proposal: null }
    }
  }
  const bmrDays = days.filter((day) => day.date >= addDays(weekEnd, -27) && day.date <= weekEnd)
  const fromKcal = Math.round(
    bmrDays.reduce((sum, day) => sum + day.bmrKcal, 0) / Math.max(1, bmrDays.length),
  )
  const step = Math.max(-MAX_BMR_STEP, Math.min(MAX_BMR_STEP, meanGap))
  return {
    weeks,
    finding: 'metabolism',
    meanGapKcalPerDay: meanGap,
    proposal: { kind: 'bmr', fromKcal, toKcal: round(fromKcal + step, 10) },
  }
}
