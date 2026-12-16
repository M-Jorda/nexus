// Epic 31 (Story 31.9) — yesterday's self. Pure: the phone compares today's effort
// with yesterday's, from its own ledger. The only adversary is yourself of yesterday,
// judged across the whole app (meals, sport, lessons, notes...).
//
// Health first, Foundations kept: NO XP is ever removed. Doing less than yesterday is
// neutral and shown gently, never as a loss; a day of Repos (yesterday or today) or a
// day with nothing to compare means no comparison at all. Beating yesterday pays a
// small fixed bonus, once a day. To leave no feedback loop, the effort that is compared
// leaves out every bonus: the quest, this bonus itself, and the streak's percentage.
// Every number is a STARTING VALUE, tuned by playing.

import { XP_DAILY_CAP_PER_RING } from './xp-rules'
import { QUEST_SOURCE } from './xp-quest'
import { STREAK_DAY_MIN_XP } from './xp-streak'

// The XP event the bonus is written as (sourceId = the day it is earned on). Like the
// quest bonus it is not a ring's day gain: exempt from the daily cap, and it does not
// make a day count for the streak. Its ring is Vide (knowing yourself).
export const YESTERDAY_SOURCE = 'yesterday'
export const YESTERDAY_RING = 'vide'
// The bonus: one fixed amount, once a day (about a weigh-in; a workout is 40). A day
// can never grow it, so the day's total stays bounded.
export const YESTERDAY_BONUS_XP = 10
// Yesterday must have been worth at least a counted streak day, otherwise there is
// nothing to beat: no comparison (neutral).
export const YESTERDAY_MIN_XP = STREAK_DAY_MIN_XP

// Every source that is a bonus on top of the actions, not an action: left out of a
// day's activity (streak, regularity, Renaissance, relics) and out of this comparison.
export const XP_BONUS_SOURCES = [QUEST_SOURCE, YESTERDAY_SOURCE] as const
export const isBonusSource = (source: string): boolean => (XP_BONUS_SOURCES as readonly string[]).includes(source)
export const isYesterdaySource = (source: string): boolean => source === YESTERDAY_SOURCE

export interface EffortRow {
  day: string
  ring: string
  source: string
  amount: number
  // The streak's bonus (percent) frozen into the amount.
  bonusPct?: number
  // The Héritage (history read at install time) is not a day's effort.
  legacy?: boolean
}

// What an action is worth without any bonus: the amount taken back to before the
// streak's percentage. A bonus event, a mark or the Héritage is worth nothing here.
export function effortOf(row: EffortRow): number {
  if (row.legacy || isBonusSource(row.source) || row.amount <= 0) return 0
  return Math.round((row.amount * 100) / (100 + Math.max(0, row.bonusPct ?? 0)))
}

// A day's effort: per ring, the actions' amounts without the streak percentage, capped
// at the ring's daily cap. A ring whose stored total reached the cap counts as the cap
// itself (the percentage was taken out of an already-capped amount, which would
// undervalue it and make a full day unable to beat the previous full day).
export function dayEffort(rows: readonly EffortRow[], day: string): number {
  const rings = new Map<string, { stored: number; effort: number }>()
  for (const row of rows) {
    if (row.day !== day || row.legacy || isBonusSource(row.source) || row.amount <= 0) continue
    const one = rings.get(row.ring) ?? { stored: 0, effort: 0 }
    one.stored += row.amount
    one.effort += effortOf(row)
    rings.set(row.ring, one)
  }
  let total = 0
  for (const one of rings.values()) {
    total += one.stored >= XP_DAILY_CAP_PER_RING ? XP_DAILY_CAP_PER_RING : Math.min(XP_DAILY_CAP_PER_RING, one.effort)
  }
  return total
}

// none: no comparison (Repos, or nothing to compare) · behind: not yet past
// yesterday (neutral, also when equal) · ahead: past yesterday.
export type YesterdayState = 'none' | 'behind' | 'ahead'

export interface YesterdayComparison {
  state: YesterdayState
  yesterday: number
  today: number
  // What is still to do to pass yesterday (behind only), never negative.
  toBeat: number
  // The bonus this comparison earns: YESTERDAY_BONUS_XP when ahead, else 0.
  bonus: number
}

export function compareYesterday(input: {
  today: string
  rows: readonly EffortRow[]
  restDays: ReadonlySet<string>
}): YesterdayComparison {
  const before = new Date(`${input.today}T00:00:00Z`)
  before.setUTCDate(before.getUTCDate() - 1)
  const yesterdayDay = before.toISOString().slice(0, 10)
  const yesterday = dayEffort(input.rows, yesterdayDay)
  const today = dayEffort(input.rows, input.today)
  if (input.restDays.has(input.today) || input.restDays.has(yesterdayDay) || yesterday < YESTERDAY_MIN_XP) {
    return { state: 'none', yesterday, today, toBeat: 0, bonus: 0 }
  }
  if (today > yesterday) return { state: 'ahead', yesterday, today, toBeat: 0, bonus: YESTERDAY_BONUS_XP }
  return { state: 'behind', yesterday, today, toBeat: yesterday - today + 1, bonus: 0 }
}

// The amount to write for today's bonus, or null when nothing is to be written: an
// event already in the ledger is never rewritten, lowered or paid twice (a later
// deletion of an action never takes a granted bonus back).
export function yesterdayEventAmount(existing: number | null, comparison: YesterdayComparison): number | null {
  if (existing !== null) return null
  return comparison.bonus > 0 ? comparison.bonus : null
}

// The rules as the "Comment gagner de l'XP" screen shows them, from the constants.
export function yesterdayRulesListing() {
  return { bonus: YESTERDAY_BONUS_XP, minYesterday: YESTERDAY_MIN_XP }
}
