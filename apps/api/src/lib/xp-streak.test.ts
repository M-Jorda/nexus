import { describe, expect, it } from 'vitest'
import {
  REBIRTH_COOLDOWN_DAYS,
  REST_DAYS_PER_MONTH,
  STREAK_BONUS_MAX,
  STREAK_BROKEN_SHOWN_DAYS,
  STREAK_DAY_MIN_XP,
  XP_RULES_VERSION,
  addDay,
  bonusForNew,
  capDay,
  dayTotals,
  effectiveRestDays,
  eventRaw,
  isMarkSource,
  mondayOf,
  plannedRestDays,
  rebirthStatus,
  restDaysToStart,
  restQuota,
  streakBonusPct,
  streakRulesListing,
  streakState,
  upcomingRestDays,
  weeklyRegularity,
  xpFor,
  type StreakInput,
} from '@nexus/types'

// Story 31.3 — streaks, the pause and taking it back. December 2026: the 1st is a
// Tuesday, the 7th a Monday.

const run = (from: string, count: number, xp = 20): Array<[string, number]> =>
  Array.from({ length: count }, (_, i) => [addDay(from, i), xp])

const input = (days: Array<[string, number]>, today: string, extra: Partial<StreakInput> = {}): StreakInput => ({
  dayXp: new Map(days),
  today,
  ...extra,
})

describe('streak: days and bonus', () => {
  it('counts a day from 10 XP, not 9', () => {
    expect(STREAK_DAY_MIN_XP).toBe(10)
    expect(streakState(input([['2026-12-01', 9]], '2026-12-02')).current).toBe(0)
    expect(streakState(input([['2026-12-01', 10]], '2026-12-02')).current).toBe(1)
  })

  it('gives +1 % a day of streak, capped at +50 %', () => {
    expect(streakBonusPct(0)).toBe(0)
    expect(streakBonusPct(10)).toBe(10)
    expect(streakBonusPct(50)).toBe(50)
    expect(streakBonusPct(80)).toBe(STREAK_BONUS_MAX)
    const state = streakState(input(run('2026-10-01', 70), '2026-12-09'))
    expect(state.lengthBefore).toBe(69)
    expect(state.bonusPct).toBe(50)
  })

  it("takes today's bonus from the days before today, never from today itself", () => {
    const state = streakState(input(run('2026-12-01', 6), '2026-12-06'))
    expect(state.current).toBe(6)
    expect(state.lengthBefore).toBe(5)
    expect(state.bonusPct).toBe(5)
  })

  it('does not call today missed while it is not over', () => {
    const state = streakState(input(run('2026-12-01', 5), '2026-12-06'))
    expect(state.current).toBe(5)
    expect(state.broken).toBeNull()
    expect(state.bonusPct).toBe(5)
  })

  it('applies the bonus to base × proof, rounded, before the cap (the cap stays strict)', () => {
    expect(xpFor('workout', 'declared', 10)).toBe(44)
    expect(xpFor('workout', 'measured', 10)).toBe(88)
    expect(xpFor('habit', 'declared', 50)).toBe(12)
    expect(xpFor('habit', 'declared')).toBe(8)
    const granted = capDay([
      { id: 'a', at: 1, raw: xpFor('workout', 'measured', 50) },
      { id: 'b', at: 2, raw: xpFor('workout', 'measured', 50) },
    ])
    expect(granted.get('a')).toBe(120)
    expect(granted.get('b')).toBe(0)
  })

  it('gives the Héritage no bonus', () => {
    expect(bonusForNew(true, 30)).toBe(0)
    expect(bonusForNew(false, 30)).toBe(30)
  })
})

describe('streak: breaking', () => {
  const days = run('2026-12-01', 5) // 1..5 active, the 6th missed

  it('breaks on a missed day and remembers the length', () => {
    const state = streakState(input(days, '2026-12-08'))
    expect(state.current).toBe(0)
    expect(state.bonusPct).toBe(0)
    expect(state.broken).toEqual({ length: 5, breakDay: '2026-12-06', daysSince: 2 })
  })

  it('shows the broken length for 3 days, then forgets it', () => {
    expect(STREAK_BROKEN_SHOWN_DAYS).toBe(3)
    expect(streakState(input(days, '2026-12-09')).broken?.daysSince).toBe(3)
    expect(streakState(input(days, '2026-12-10')).broken).toBeNull()
  })

  it('starts again at 1 after a break, the old length is kept beside it', () => {
    const state = streakState(input([...days, ['2026-12-07', 30]], '2026-12-07'))
    expect(state.current).toBe(1)
    expect(state.broken?.length).toBe(5)
  })
})

describe('streak: Renaissance', () => {
  // 1..5 active, the 6th missed (the break); today is the 7th or the 8th.
  const base = run('2026-12-01', 5)
  const actions = (...rings: Array<'terre' | 'eau' | 'feu' | 'vent' | 'vide'>) =>
    rings.map((ring) => ({ day: '2026-12-07', ring }))

  it('is open within 48 h of the break with 3 actions from 2 rings', () => {
    const status = rebirthStatus(input([...base, ['2026-12-07', 15]], '2026-12-07'), actions('terre', 'terre', 'eau'))
    expect(status).toMatchObject({
      available: true,
      ready: true,
      breakDay: '2026-12-06',
      length: 5,
      actions: 3,
      rings: 2,
    })
  })

  it('shows the progress and is not ready with 2 actions', () => {
    const status = rebirthStatus(input([...base, ['2026-12-07', 15]], '2026-12-07'), actions('terre', 'eau'))
    expect(status).toMatchObject({ available: true, ready: false, actions: 2, rings: 2 })
  })

  it('is not ready with 3 actions from one ring', () => {
    const status = rebirthStatus(input([...base, ['2026-12-07', 15]], '2026-12-07'), actions('terre', 'terre', 'terre'))
    expect(status).toMatchObject({ ready: false, rings: 1 })
  })

  it('does not count actions from before the missed day', () => {
    const early = [{ day: '2026-12-05', ring: 'eau' as const }, ...actions('terre', 'terre')]
    expect(rebirthStatus(input([...base, ['2026-12-07', 15]], '2026-12-07'), early)).toMatchObject({
      ready: false,
      actions: 2,
    })
  })

  it('is still open on the second day, closed on the third (48 h)', () => {
    const second = input(base, '2026-12-08')
    expect(rebirthStatus(second, []).available).toBe(true)
    expect(rebirthStatus(input(base, '2026-12-09'), []).available).toBe(false)
  })

  it('is not offered when nothing is broken', () => {
    expect(rebirthStatus(input(run('2026-12-01', 5), '2026-12-05'), []).available).toBe(false)
  })

  it('restores the previous length, the missed day not counted', () => {
    const rebirths = [{ day: '2026-12-07', breakDay: '2026-12-06' }]
    const state = streakState(input([...base, ['2026-12-07', 15]], '2026-12-07', { rebirths }))
    expect(state.current).toBe(6)
    expect(state.broken).toBeNull()
  })

  it('bridges an idle day between the break and the Renaissance', () => {
    const rebirths = [{ day: '2026-12-08', breakDay: '2026-12-06' }]
    const state = streakState(input([...base, ['2026-12-08', 15]], '2026-12-08', { rebirths }))
    expect(state.current).toBe(6)
  })

  it('waits 14 days between two Renaissances', () => {
    expect(REBIRTH_COOLDOWN_DAYS).toBe(14)
    const used = [{ day: '2026-11-25', breakDay: '2026-11-24' }]
    const early = rebirthStatus(input(base, '2026-12-08', { rebirths: used }), actions('terre', 'eau', 'feu'))
    expect(early.available).toBe(false)
    expect(early.nextFrom).toBe('2026-12-09')
    const free = [{ day: '2026-11-24', breakDay: '2026-11-23' }]
    const later = rebirthStatus(input(base, '2026-12-08', { rebirths: free }), actions('terre', 'eau', 'feu'))
    expect(later.available).toBe(true)
  })
})

describe('streak: Repos', () => {
  it('freezes the streak: nothing lost, no growth on idle days', () => {
    const days: Array<[string, number]> = [...run('2026-12-01', 3), ['2026-12-07', 20]]
    const state = streakState(input(days, '2026-12-07', { restDays: ['2026-12-04', '2026-12-05', '2026-12-06'] }))
    expect(state.current).toBe(4)
    expect(state.broken).toBeNull()
    const during = streakState(
      input(run('2026-12-01', 3), '2026-12-05', {
        restDays: ['2026-12-04', '2026-12-05', '2026-12-06'],
      }),
    )
    expect(during.current).toBe(3)
    expect(during.lengthBefore).toBe(3)
    expect(during.resting).toBe(true)
  })

  it('counts a Repos day that earned enough (starting Repos today keeps what today earned)', () => {
    const state = streakState(input(run('2026-12-01', 4), '2026-12-05', { restDays: ['2026-12-03'] }))
    expect(state.current).toBe(4)
    const today = streakState(input(run('2026-12-01', 4), '2026-12-04', { restDays: ['2026-12-04'] }))
    expect(today.current).toBe(4)
    expect(today.lengthBefore).toBe(3)
    expect(today.resting).toBe(true)
  })

  it('lists the coming Repos days once each, in order', () => {
    expect(upcomingRestDays(['2026-12-11', '2026-12-09', '2026-12-09', '2026-12-05'], '2026-12-09')).toEqual([
      '2026-12-09',
      '2026-12-11',
    ])
  })

  it('shows the quota before starting and counts the month only', () => {
    expect(REST_DAYS_PER_MONTH).toBe(7)
    expect(restQuota([], '2026-12-09')).toMatchObject({ used: 0, left: 7, limit: 7 })
    expect(restQuota(['2026-11-30', '2026-12-01', '2026-12-02'], '2026-12-09')).toMatchObject({
      used: 2,
      left: 5,
    })
  })

  it('lets a period cross a month boundary, each month with its own quota', () => {
    expect(restDaysToStart([], '2026-11-29', 5)).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ])
    const used = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']
    expect(restDaysToStart(used, '2026-11-29', 5)).toEqual(['2026-11-29'])
    expect(restDaysToStart([...used, '2026-11-07'], '2026-11-29', 3)).toEqual([])
  })

  it('applies the normal rule past the quota', () => {
    const rest = run('2026-12-01', 9).map(([day]) => day)
    expect(effectiveRestDays(rest, 7).size).toBe(7)
    // Judging past days accepts up to the base quota plus the Sablier's one day.
    expect(effectiveRestDays(rest).size).toBe(8)
    const state = streakState(input([['2026-11-30', 20]], '2026-12-10', { restDays: rest }))
    expect(state.broken?.breakDay).toBe('2026-12-09')
    expect(state.current).toBe(0)
  })
})

describe('streak: the training programme', () => {
  it('finds the planned rest days of a week with sessions, and none in a week without', () => {
    // Monday 7th and Wednesday 9th trained: Tuesday and Thursday-Sunday rest; the
    // week of the 14th has no session, so no programme, so no planned rest.
    const rest = plannedRestDays(['2026-12-07', '2026-12-09'], '2026-12-07', '2026-12-20')
    expect([...rest].sort()).toEqual(['2026-12-08', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
    expect(mondayOf('2026-12-13')).toBe('2026-12-07')
  })

  it('never breaks the streak, and uses no Repos', () => {
    const plannedRest = new Set(['2026-12-04'])
    const days: Array<[string, number]> = [...run('2026-12-01', 3), ['2026-12-05', 20]]
    const state = streakState(input(days, '2026-12-05', { plannedRest }))
    expect(state.current).toBe(4)
    expect(state.broken).toBeNull()
    expect(restQuota([], '2026-12-05').used).toBe(0)
    // Without the plan, the same gap breaks it.
    expect(streakState(input(days, '2026-12-05')).current).toBe(1)
  })

  it('counts a planned rest day as a normal day when something was done', () => {
    const state = streakState(input(run('2026-12-01', 4), '2026-12-05', { plannedRest: new Set(['2026-12-03']) }))
    expect(state.current).toBe(4)
  })
})

describe('streak: weekly regularity', () => {
  const ev = (day: string, ring: 'terre' | 'eau', amount = 12) => ({ day, ring, amount })

  it('counts weeks with 4 active days or more, per ring', () => {
    // Today Wed 9th. Last week (30 Nov – 6 Dec): terre 4 days; the week before: 3 days.
    const events = [
      ev('2026-12-07', 'terre'),
      ev('2026-12-08', 'terre'),
      ev('2026-12-09', 'terre'),
      ev('2026-12-01', 'terre'),
      ev('2026-12-02', 'terre'),
      ev('2026-12-03', 'terre'),
      ev('2026-12-04', 'terre'),
      ev('2026-11-24', 'terre'),
      ev('2026-11-25', 'terre'),
      ev('2026-11-26', 'terre'),
      ev('2026-12-08', 'eau', 9),
    ]
    const result = weeklyRegularity(events, '2026-12-09')
    expect(result.terre).toMatchObject({ activeDays: 3, regularNow: false, weeks: 1 })
    expect(result.eau).toMatchObject({ activeDays: 0, weeks: 0 })
    const more = weeklyRegularity([...events, ev('2026-12-10', 'terre')], '2026-12-10')
    expect(more.terre).toMatchObject({ activeDays: 4, regularNow: true, weeks: 2 })
  })

  it('adds the day of two small actions of the same ring', () => {
    const result = weeklyRegularity([ev('2026-12-08', 'eau', 6), ev('2026-12-08', 'eau', 6)], '2026-12-09')
    expect(result.eau.activeDays).toBe(1)
  })
})

describe('streak: events, versions and idempotence', () => {
  it('moves the rules version to 3 and leaves a version-1 event as it was', () => {
    expect(XP_RULES_VERSION).toBe(3)
    const old = {
      source: 'workout',
      proof: 'declared' as const,
      amount: 40,
      rulesVersion: 1,
      bonusPct: 0,
    }
    expect(eventRaw(old)).toEqual({ raw: 40, fixed: true })
    // Even when the base number of the source later changes, a version-1 amount stays.
    expect(eventRaw({ ...old, amount: 37 })).toEqual({ raw: 37, fixed: true })
  })

  it('works out a version-1 event again only when a better proof raises it, with no bonus', () => {
    const old = {
      source: 'workout',
      proof: 'declared' as const,
      amount: 40,
      rulesVersion: 1,
      bonusPct: 0,
    }
    expect(eventRaw(old, 'measured')).toEqual({ raw: 80, fixed: false })
  })

  it('keeps the bonus an event was earned with', () => {
    const fresh = {
      source: 'workout',
      proof: 'declared' as const,
      amount: 44,
      rulesVersion: XP_RULES_VERSION,
      bonusPct: 10,
    }
    expect(eventRaw(fresh)).toEqual({ raw: 44, fixed: false })
    expect(eventRaw(fresh, 'measured')).toEqual({ raw: 88, fixed: false })
  })

  it('keeps a mark as it is (amount 0, never reworked)', () => {
    const mark = {
      source: 'rest',
      proof: 'declared' as const,
      amount: 0,
      rulesVersion: 2,
      bonusPct: 0,
    }
    expect(eventRaw(mark)).toEqual({ raw: 0, fixed: true })
    expect(isMarkSource('rest')).toBe(true)
    expect(isMarkSource('rebirth')).toBe(true)
    expect(isMarkSource('workout')).toBe(false)
  })

  it('gives the same answer twice, and a later Repos does not change what a past day earned', () => {
    const days = run('2026-12-01', 5)
    const once = streakState(input(days, '2026-12-05'))
    expect(streakState(input(days, '2026-12-05'))).toEqual(once)
    // The bonus of day 5 is frozen into its events from days 1-4 (4 %); a Repos marked
    // afterwards on a later day leaves the earlier days' own streak the same.
    const later = streakState(input(days, '2026-12-05', { restDays: ['2026-12-06'] }))
    expect(later.bonusPct).toBe(once.bonusPct)
    expect(
      dayTotals([
        { day: 'a', amount: 3 },
        { day: 'a', amount: 4 },
      ]).get('a'),
    ).toBe(7)
  })

  it('writes its rules from the constants, never twice', () => {
    const rules = streakRulesListing()
    expect(rules.dayMinXp).toBe(STREAK_DAY_MIN_XP)
    expect(rules.rebirth.windowHours).toBe(48)
    expect(rules.restDaysPerMonth).toBe(REST_DAYS_PER_MONTH)
    expect(rules.rebirth.cooldownDays).toBe(REBIRTH_COOLDOWN_DAYS)
  })
})
