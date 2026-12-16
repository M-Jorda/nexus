import { describe, expect, it } from 'vitest'
import {
  QUEST_SOURCE,
  STREAK_DAY_MIN_XP,
  XP_DAILY_CAP_PER_RING,
  XP_BASE,
  YESTERDAY_BONUS_XP,
  YESTERDAY_MIN_XP,
  YESTERDAY_SOURCE,
  compareYesterday,
  dayEffort,
  effortOf,
  isBonusSource,
  yesterdayEventAmount,
  yesterdayRulesListing,
  type EffortRow,
} from '@nexus/types'

// Story 31.9 — yesterday's self. Today is 2026-12-09, yesterday the 8th.
const TODAY = '2026-12-09'
const YESTERDAY = '2026-12-08'
const row = (day: string, amount: number, over: Partial<EffortRow> = {}): EffortRow => ({
  day,
  ring: 'terre',
  source: 'workout',
  amount,
  ...over,
})
const none = new Set<string>()

describe('the effort that is compared', () => {
  it('leaves out every bonus: quest, yesterday, the streak percentage, the Héritage', () => {
    expect(effortOf(row(TODAY, 40))).toBe(40)
    expect(effortOf(row(TODAY, 50, { bonusPct: 25 }))).toBe(40)
    expect(effortOf(row(TODAY, 40, { source: QUEST_SOURCE }))).toBe(0)
    expect(effortOf(row(TODAY, 10, { source: YESTERDAY_SOURCE }))).toBe(0)
    expect(effortOf(row(TODAY, 40, { legacy: true }))).toBe(0)
    expect(effortOf(row(TODAY, 0))).toBe(0)
    expect(isBonusSource(QUEST_SOURCE) && isBonusSource(YESTERDAY_SOURCE) && !isBonusSource('meal')).toBe(true)
    expect(dayEffort([row(TODAY, 40), row(YESTERDAY, 20), row(TODAY, 5, { source: 'meal' })], TODAY)).toBe(45)
  })
})

describe('capped rings', () => {
  it('counts a ring that reached its cap as the cap, whatever the streak percentage', () => {
    const capped = (day: string, pct: number) => [row(day, 120, { bonusPct: pct })]
    expect(dayEffort(capped(YESTERDAY, 30), YESTERDAY)).toBe(XP_DAILY_CAP_PER_RING)
    expect(dayEffort(capped(TODAY, 31), TODAY)).toBe(XP_DAILY_CAP_PER_RING)
    // Never above the cap, even summing many actions.
    expect(dayEffort([row(TODAY, 100), row(TODAY, 100)], TODAY)).toBe(XP_DAILY_CAP_PER_RING)
    // Different rings add up.
    expect(dayEffort([row(TODAY, 40), row(TODAY, 20, { ring: 'eau' })], TODAY)).toBe(60)
  })
})

describe('beating yesterday', () => {
  it('pays one small fixed bonus when today passes yesterday', () => {
    const rows = [row(YESTERDAY, 30), row(TODAY, 40)]
    const result = compareYesterday({ today: TODAY, rows, restDays: none })
    expect(result).toMatchObject({ state: 'ahead', yesterday: 30, today: 40, bonus: YESTERDAY_BONUS_XP, toBeat: 0 })
  })

  it('is neutral when behind or equal: nothing taken, only what is left to pass', () => {
    const behind = compareYesterday({ today: TODAY, rows: [row(YESTERDAY, 30), row(TODAY, 10)], restDays: none })
    expect(behind).toMatchObject({ state: 'behind', bonus: 0, toBeat: 21 })
    const equal = compareYesterday({ today: TODAY, rows: [row(YESTERDAY, 30), row(TODAY, 30)], restDays: none })
    expect(equal).toMatchObject({ state: 'behind', bonus: 0, toBeat: 1 })
    const nothing = compareYesterday({ today: TODAY, rows: [row(YESTERDAY, 30)], restDays: none })
    expect(nothing.bonus).toBe(0)
    expect(nothing.toBeat).toBeGreaterThanOrEqual(0)
  })

  it('has no comparison on a Repos day (yesterday or today) or with nothing to beat', () => {
    const rows = [row(YESTERDAY, 30), row(TODAY, 60)]
    expect(compareYesterday({ today: TODAY, rows, restDays: new Set([TODAY]) }).state).toBe('none')
    expect(compareYesterday({ today: TODAY, rows, restDays: new Set([YESTERDAY]) }).state).toBe('none')
    expect(compareYesterday({ today: TODAY, rows: [row(TODAY, 60)], restDays: none })).toMatchObject({
      state: 'none',
      bonus: 0,
    })
    const tiny = [row(YESTERDAY, YESTERDAY_MIN_XP - 1), row(TODAY, 60)]
    expect(compareYesterday({ today: TODAY, rows: tiny, restDays: none }).bonus).toBe(0)
    expect(YESTERDAY_MIN_XP).toBe(STREAK_DAY_MIN_XP)
  })

  it('has no feedback loop: yesterday\'s own bonuses never raise the bar', () => {
    const rows = [
      row(YESTERDAY, 20),
      row(YESTERDAY, YESTERDAY_BONUS_XP, { source: YESTERDAY_SOURCE }),
      row(YESTERDAY, 120, { source: QUEST_SOURCE }),
      row(TODAY, 25),
    ]
    expect(compareYesterday({ today: TODAY, rows, restDays: none })).toMatchObject({ yesterday: 20, state: 'ahead' })
  })

  it('is idempotent per day: an existing event is never rewritten', () => {
    const ahead = compareYesterday({ today: TODAY, rows: [row(YESTERDAY, 30), row(TODAY, 40)], restDays: none })
    expect(yesterdayEventAmount(null, ahead)).toBe(YESTERDAY_BONUS_XP)
    expect(yesterdayEventAmount(YESTERDAY_BONUS_XP, ahead)).toBeNull()
    const behind = compareYesterday({ today: TODAY, rows: [row(YESTERDAY, 30)], restDays: none })
    expect(yesterdayEventAmount(null, behind)).toBeNull()
    // Never lowered when the action behind it is deleted later.
    expect(yesterdayEventAmount(YESTERDAY_BONUS_XP, behind)).toBeNull()
  })
})

describe('the numbers', () => {
  it('stay small next to the XP scale and bounded per day', () => {
    expect(YESTERDAY_BONUS_XP).toBeLessThan(XP_BASE.workout.base)
    expect(YESTERDAY_BONUS_XP).toBeLessThan(XP_DAILY_CAP_PER_RING)
    expect(yesterdayRulesListing()).toEqual({ bonus: YESTERDAY_BONUS_XP, minYesterday: YESTERDAY_MIN_XP })
  })
})
