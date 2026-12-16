// Epic 31 (Story 31.3) — streaks, the pause and taking it back. Pure: the phone's
// scanner and the traveller screen read the same numbers (all STARTING VALUES,
// tuned by playing). The streak is DERIVED from the ledger's per-day totals and
// from two kinds of small marks (a rest day, a rebirth); nothing about it is
// stored. Health first: a planned rest day of the training programme and a day
// of Repos never break it.

import { XP_RINGS, type XpRing } from './xp-rules'

// A day counts when it earned at least this much XP.
export const STREAK_DAY_MIN_XP = 10
// +1 % XP per day of streak, up to +50 %.
export const STREAK_BONUS_PER_DAY = 1
export const STREAK_BONUS_MAX = 50
// The length of a broken streak stays shown this many days.
export const STREAK_BROKEN_SHOWN_DAYS = 3

// Renaissance: within 48 h of the break (the two days after the missed one),
// 3 actions from at least 2 rings restore the previous length (the missed day is
// not counted); once every 14 days at most.
export const REBIRTH_WINDOW_DAYS = 2
export const REBIRTH_ACTIONS = 3
export const REBIRTH_RINGS = 2
export const REBIRTH_COOLDOWN_DAYS = 14

// Repos: up to this many days a calendar month in total.
export const REST_DAYS_PER_MONTH = 7
// The most a comfort item (Sablier) adds to that quota. The quota is checked when a
// Repos is taken; judging past days accepts every written mark up to this ceiling, so
// taking the item off later never rewrites history.
export const REST_DAYS_BONUS_MAX = 1

// A ring's week is regular from this many active days.
export const REGULAR_WEEK_ACTIVE_DAYS = 4

// The marks live in the ledger as XpEvents of amount 0 (no new synced entity):
// `rest`: one per day of Repos, sourceId = day · `rebirth`: day = the day it was
// taken, sourceId = the missed day it takes back.
// Story 31.7 adds two more of the same kind: `equip` (the item worn in a slot, sourceId
// = `slot:itemId`, day = the day it was put on) and `intent` (the item put forward for a
// week, sourceId = `weekStart:itemId`).
// Story 33.1 adds `heritage`: the day the new curve started, sourceId = the lifetime XP it
// converted into Éclats. The level of the game counts only what was earned after it.
export const XP_MARK_SOURCES = ['rest', 'rebirth', 'equip', 'intent', 'heritage'] as const
export type XpMarkSource = (typeof XP_MARK_SOURCES)[number]
export const isMarkSource = (source: string): source is XpMarkSource =>
  (XP_MARK_SOURCES as readonly string[]).includes(source)

// ---------------------------------------------------------------- days

// "YYYY-MM-DD" arithmetic, in UTC so a time zone never shifts a day.
export function addDay(day: string, delta: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}

export function daySpan(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

export function mondayOf(day: string): string {
  return addDay(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7))
}

// ---------------------------------------------------------------- bonus

export function streakBonusPct(length: number): number {
  return Math.max(0, Math.min(STREAK_BONUS_MAX, Math.floor(length) * STREAK_BONUS_PER_DAY))
}

// ---------------------------------------------------------------- Repos

// The Repos days that really count: in each calendar month only the first
// REST_DAYS_PER_MONTH + REST_DAYS_BONUS_MAX (by date) are protected; the real quota
// (with or without Sablier) was applied when each mark was written (restDaysToStart).
export function effectiveRestDays(
  restDays: Iterable<string>,
  perMonth: number = REST_DAYS_PER_MONTH + REST_DAYS_BONUS_MAX,
): Set<string> {
  const used = new Map<string, number>()
  const effective = new Set<string>()
  for (const day of [...new Set(restDays)].sort()) {
    const month = day.slice(0, 7)
    const count = used.get(month) ?? 0
    if (count >= perMonth) continue
    used.set(month, count + 1)
    effective.add(day)
  }
  return effective
}

export interface RestQuota {
  month: string
  limit: number
  used: number
  left: number
}

// What is left of the month's Repos (the month of `today`), shown before starting.
export function restQuota(
  restDays: Iterable<string>,
  today: string,
  perMonth: number = REST_DAYS_PER_MONTH,
): RestQuota {
  const month = today.slice(0, 7)
  const used = [...new Set(restDays)].filter((day) => day.startsWith(month)).length
  return {
    month,
    limit: perMonth,
    used: Math.min(used, perMonth),
    left: Math.max(0, perMonth - used),
  }
}

// The days a Repos started today can cover, at most `wanted`: it stops at the
// first day whose month has no quota left (a month boundary counts each month's
// own quota). Empty when today has none left.
export function restDaysToStart(
  restDays: Iterable<string>,
  today: string,
  wanted: number,
  perMonth: number = REST_DAYS_PER_MONTH,
): string[] {
  const marked = new Set(restDays)
  const used = new Map<string, number>()
  for (const day of marked) used.set(day.slice(0, 7), (used.get(day.slice(0, 7)) ?? 0) + 1)
  const days: string[] = []
  for (let offset = 0; offset < wanted; offset += 1) {
    const day = addDay(today, offset)
    if (marked.has(day)) continue
    const month = day.slice(0, 7)
    const count = used.get(month) ?? 0
    if (count >= perMonth) break
    used.set(month, count + 1)
    days.push(day)
  }
  return days
}

// The Repos days still to come (today included), once each, in order.
export function upcomingRestDays(restDays: Iterable<string>, today: string): string[] {
  return [...new Set(restDays)].filter((day) => day >= today).sort()
}

// ---------------------------------------------------------------- programme

// The rest days of the training programme: in a week (Monday to Sunday) that has
// at least one planned session, every day without one. A week with no session
// planned has no programme, so no planned rest day. Limited to [from, to].
export function plannedRestDays(sessionDays: Iterable<string>, from: string, to: string): Set<string> {
  const weeks = new Set<string>()
  const trained = new Set<string>()
  for (const day of sessionDays) {
    trained.add(day)
    weeks.add(mondayOf(day))
  }
  const rest = new Set<string>()
  for (let day = from; day <= to; day = addDay(day, 1)) {
    if (weeks.has(mondayOf(day)) && !trained.has(day)) rest.add(day)
  }
  return rest
}

// ---------------------------------------------------------------- the streak

export interface Rebirth {
  // The day it was taken.
  day: string
  // The missed day it takes back.
  breakDay: string
}

export interface StreakInput {
  // XP earned per day, all rings together.
  dayXp: ReadonlyMap<string, number>
  // Days marked Repos (the quota is applied here).
  restDays?: Iterable<string>
  rebirths?: readonly Rebirth[]
  // Rest days of the training programme.
  plannedRest?: ReadonlySet<string>
  // Story 31.7 comfort of an equipped item (Plume de phénix); the base value applies
  // when absent. (Sablier's Repos is only checked when a Repos is taken.)
  rebirthCooldownDays?: number
  today: string
}

export interface StreakState {
  // Days in a row, today included when today already counts.
  current: number
  // The length as of yesterday: the bonus of today's actions comes from it.
  lengthBefore: number
  // The bonus (percent) an action earned today gets.
  bonusPct: number
  // The streak that broke last, with the missed day; null when there is none.
  broken: { length: number; breakDay: string; daysSince: number } | null
  // Today is a day of Repos (the streak is frozen).
  resting: boolean
}

// Walks the days one by one. A day counts at STREAK_DAY_MIN_XP. A day that does
// not count breaks a running streak, unless it is neutral: a Repos day, a planned
// rest day of the programme, or a day a Renaissance took back (from the missed day
// up to the day before the Renaissance). Today is never "missed": it is not over.
// A Repos day with nothing earned is frozen (no break, no growth); one that earned
// enough counts like any day. A planned rest day trained anyway is a normal day.
export function streakState(input: StreakInput): StreakState {
  const { dayXp, today } = input
  const rests = effectiveRestDays(input.restDays ?? [])
  const bridged = new Set<string>()
  for (const rebirth of input.rebirths ?? []) {
    for (let day = rebirth.breakDay; day < rebirth.day; day = addDay(day, 1)) bridged.add(day)
  }
  const planned = input.plannedRest ?? new Set<string>()
  const days = [...dayXp.keys(), ...rests].filter((day) => day <= today).sort()
  const first = days[0]
  let length = 0
  let broken: StreakState['broken'] = null
  let lengthBefore = 0
  if (first) {
    for (let day = first; day <= today; day = addDay(day, 1)) {
      if (day === today) lengthBefore = length
      const counts = (dayXp.get(day) ?? 0) >= STREAK_DAY_MIN_XP
      // A day that earned enough counts, Repos or not (starting Repos late in the
      // day never loses what was already earned); a Repos day that earned nothing
      // is frozen, never missed.
      if (counts) {
        length += 1
        continue
      }
      if (rests.has(day)) continue
      if (day === today) continue
      if (planned.has(day) || bridged.has(day)) continue
      if (length > 0) {
        broken = { length, breakDay: day, daysSince: daySpan(day, today) }
        length = 0
      }
    }
  }
  return {
    current: length,
    lengthBefore,
    bonusPct: streakBonusPct(lengthBefore),
    broken: broken && broken.daysSince <= STREAK_BROKEN_SHOWN_DAYS ? broken : null,
    resting: rests.has(today),
  }
}

// ---------------------------------------------------------------- Renaissance

export interface RebirthStatus {
  // The window is open and the cooldown is over: the action is shown.
  available: boolean
  // Its conditions are met: it can be taken now.
  ready: boolean
  breakDay: string | null
  length: number
  actions: number
  rings: number
  needActions: number
  needRings: number
  // When the cooldown lets the next one happen (a day), null when it is free.
  nextFrom: string | null
}

export interface ActionLike {
  day: string
  ring: XpRing
}

// Taking back a broken streak. `actions` are the actions that earned XP (any
// ring); the ones after the missed day, up to today, count.
export function rebirthStatus(input: StreakInput, actions: readonly ActionLike[]): RebirthStatus {
  const state = streakState(input)
  const none: RebirthStatus = {
    available: false,
    ready: false,
    breakDay: null,
    length: 0,
    actions: 0,
    rings: 0,
    needActions: REBIRTH_ACTIONS,
    needRings: REBIRTH_RINGS,
    nextFrom: null,
  }
  const last = [...(input.rebirths ?? [])].sort((a, b) => b.day.localeCompare(a.day))[0]
  const nextFrom = last ? addDay(last.day, input.rebirthCooldownDays ?? REBIRTH_COOLDOWN_DAYS) : null
  const broken = state.broken
  if (!broken || broken.daysSince > REBIRTH_WINDOW_DAYS)
    return { ...none, nextFrom: nextFrom && nextFrom > input.today ? nextFrom : null }
  const since = actions.filter((action) => action.day > broken.breakDay && action.day <= input.today)
  const rings = new Set(since.map((action) => action.ring)).size
  const coolingDown = nextFrom !== null && input.today < nextFrom
  return {
    ...none,
    available: !coolingDown,
    ready: !coolingDown && since.length >= REBIRTH_ACTIONS && rings >= REBIRTH_RINGS,
    breakDay: broken.breakDay,
    length: broken.length,
    actions: since.length,
    rings,
    nextFrom: coolingDown ? nextFrom : null,
  }
}

// ---------------------------------------------------------------- weekly regularity

export interface RingWeek {
  ring: XpRing
  // Active days (at STREAK_DAY_MIN_XP in the ring) so far this week, Monday first.
  activeDays: number
  // This week already has REGULAR_WEEK_ACTIVE_DAYS.
  regularNow: boolean
  // Weeks in a row with that many active days: this week if it is regular, else
  // the weeks before it (an unfinished week never breaks the run).
  weeks: number
}

export function weeklyRegularity(
  events: ReadonlyArray<{ day: string; ring: XpRing; amount: number }>,
  today: string,
): Record<XpRing, RingWeek> {
  const perDay = new Map<string, number>()
  for (const event of events) {
    const key = `${event.ring}\u0000${event.day}`
    perDay.set(key, (perDay.get(key) ?? 0) + event.amount)
  }
  const result = {} as Record<XpRing, RingWeek>
  const monday = mondayOf(today)
  for (const ring of XP_RINGS) {
    const activeIn = (weekMonday: string): number => {
      let count = 0
      for (let i = 0; i < 7; i += 1) {
        if ((perDay.get(`${ring}\u0000${addDay(weekMonday, i)}`) ?? 0) >= STREAK_DAY_MIN_XP) count += 1
      }
      return count
    }
    const activeDays = activeIn(monday)
    const regularNow = activeDays >= REGULAR_WEEK_ACTIVE_DAYS
    let weeks = regularNow ? 1 : 0
    // Never further back than the ring's first event.
    const firstDay = [...perDay.keys()]
      .filter((key) => key.startsWith(`${ring}\u0000`))
      .map((key) => key.slice(ring.length + 1))
      .sort()[0]
    for (let week = addDay(monday, -7); firstDay && week >= mondayOf(firstDay); week = addDay(week, -7)) {
      if (activeIn(week) < REGULAR_WEEK_ACTIVE_DAYS) break
      weeks += 1
    }
    result[ring] = { ring, activeDays, regularNow, weeks }
  }
  return result
}

// Per-day XP from events (any ring), for streakState's input.
export function dayTotals(events: ReadonlyArray<{ day: string; amount: number }>): Map<string, number> {
  const totals = new Map<string, number>()
  for (const event of events) totals.set(event.day, (totals.get(event.day) ?? 0) + event.amount)
  return totals
}

// ---------------------------------------------------------------- listing

// The streak's rules as the "Comment gagner de l'XP" screen shows them, from the
// constants above (never typed twice).
export function streakRulesListing() {
  return {
    dayMinXp: STREAK_DAY_MIN_XP,
    bonusPerDay: STREAK_BONUS_PER_DAY,
    bonusMax: STREAK_BONUS_MAX,
    brokenShownDays: STREAK_BROKEN_SHOWN_DAYS,
    rebirth: {
      windowHours: REBIRTH_WINDOW_DAYS * 24,
      actions: REBIRTH_ACTIONS,
      rings: REBIRTH_RINGS,
      cooldownDays: REBIRTH_COOLDOWN_DAYS,
    },
    restDaysPerMonth: REST_DAYS_PER_MONTH,
    regularWeekDays: REGULAR_WEEK_ACTIVE_DAYS,
  }
}
