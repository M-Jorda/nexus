import { describe, expect, it } from 'vitest'
import {
  BOSS_EXTRA_XP,
  QUEST_BONUS_PER_GOAL,
  QUEST_KINDS,
  QUEST_MAX_GOALS,
  XP_BASE,
  bossFor,
  emptyActivity,
  goalProgress,
  isQuestResolvable,
  isQuestWeekOver,
  goalKey,
  mergeGoals,
  majorityRing,
  paceTarget,
  QUEST_RING_KINDS,
  questFocusCovered,
  proposeQuests,
  questEventAmount,
  questEventDay,
  questRulesListing,
  questWeekEnd,
  questWeekOf,
  resolveQuest,
  summarizeQuest,
  weeklyPace,
  type QuestActivity,
  type QuestGoal,
} from '@nexus/types'

// Story 31.4 — quests and the weekly boss. December 2026: Monday the 7th starts
// the week (7..13); the 14th is the next Monday.
const WEEK = '2026-12-07'
const week = (offset: number): string => {
  const date = new Date(`${WEEK}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

// Four past weeks with `perWeek` entries each, on Mondays.
const past = (perWeek: number): string[] =>
  [1, 2, 3, 4].flatMap((w) => Array.from({ length: perWeek }, (_, i) => week(-7 * w + i)))

const base = (over: Partial<Parameters<typeof proposeQuests>[0]> = {}) => ({
  weekStart: WEEK,
  today: WEEK,
  plannedSessionDays: [week(0), week(2), week(4)],
  habits: [{ id: 'h1' }],
  activity: { sessionDays: past(2), lessonDays: past(3), habitDays: { h1: past(4) } } as QuestActivity,
  restDays: [] as string[],
  ...over,
})

describe('weeks, Monday to Sunday', () => {
  it('finds the Monday, the Sunday, and when a week is over', () => {
    expect(questWeekOf('2026-12-13')).toBe('2026-12-07')
    expect(questWeekOf('2026-12-14')).toBe('2026-12-14')
    expect(questWeekEnd(WEEK)).toBe('2026-12-13')
    expect(isQuestWeekOver(WEEK, '2026-12-13')).toBe(false)
    expect(isQuestWeekOver(WEEK, '2026-12-14')).toBe(true)
    // Resolved only from the Tuesday after the week.
    expect(isQuestResolvable(WEEK, '2026-12-14')).toBe(false)
    expect(isQuestResolvable(WEEK, '2026-12-15')).toBe(true)
    expect(questEventDay(WEEK)).toBe('2026-12-14')
  })
})

describe('pace and targets', () => {
  it('never grows more than 20 % over the pace, with a floor of 1 and the ceiling of the planning', () => {
    expect(paceTarget(2, 7)).toBe(2) // 2.4 -> 2
    expect(paceTarget(5, 7)).toBe(6) // 6.0
    expect(paceTarget(3, 7)).toBe(3) // 3.6 -> 3
    expect(paceTarget(0, 7)).toBe(1)
    expect(paceTarget(0.5, 7)).toBe(1)
    expect(paceTarget(6, 4)).toBe(4) // the planning allows 4
    expect(paceTarget(3, 0)).toBe(0)
    expect(paceTarget(20, 99)).toBe(7)
  })

  it('reads the pace over the four weeks before the quest week only', () => {
    expect(weeklyPace(past(2), WEEK)).toBe(2)
    expect(weeklyPace([week(1), week(2)], WEEK)).toBe(0)
    expect(weeklyPace([week(-29)], WEEK)).toBe(0)
  })
})

describe('proposals', () => {
  it('picks three goals in three different kinds and rings when it can', () => {
    const goals = proposeQuests(base())
    expect(goals).toHaveLength(QUEST_MAX_GOALS)
    expect(goals.map((goal) => goal.kind).sort()).toEqual(['habit', 'lessons', 'sessions'])
    // Terre, Eau, then the second Terre goal last.
    expect(new Set(goals.slice(0, 2).map((goal) => goal.ring)).size).toBe(2)
    expect(goals.find((goal) => goal.kind === 'habit')?.ref).toBe('h1')
  })

  it('never goes above the sessions the calendar plans nor 20 % over the pace', () => {
    const goals = proposeQuests(base({ activity: { ...base().activity, sessionDays: past(5) } }))
    // pace 5 -> 6, but only 3 are planned.
    expect(goals.find((goal) => goal.kind === 'sessions')?.target).toBe(3)
    const calm = proposeQuests(base({ activity: { ...base().activity, sessionDays: past(1) } }))
    expect(calm.find((goal) => goal.kind === 'sessions')?.target).toBe(1)
  })

  it('has no session goal when the calendar plans none', () => {
    const goals = proposeQuests(base({ plannedSessionDays: [] }))
    expect(goals.some((goal) => goal.kind === 'sessions')).toBe(false)
  })

  it('has no lesson or habit goal for something not done in the last four weeks', () => {
    const goals = proposeQuests(base({ activity: emptyActivity() }))
    expect(goals.map((goal) => goal.kind)).toEqual(['sessions'])
    expect(proposeQuests(base({ activity: emptyActivity(), plannedSessionDays: [] }))).toEqual([])
  })

  it('takes two habits when there is no other kind left, preferring the steadier one', () => {
    const activity: QuestActivity = { sessionDays: [], lessonDays: [], habitDays: { a: past(2), b: past(5) } }
    const goals = proposeQuests(base({ plannedSessionDays: [], habits: [{ id: 'a' }, { id: 'b' }], activity }))
    expect(goals.map((goal) => goal.ref)).toEqual(['b', 'a'])
  })

  it('keeps a habit planned a few times a week under that', () => {
    const activity: QuestActivity = { sessionDays: [], lessonDays: [], habitDays: { a: past(6) } }
    const goals = proposeQuests(base({ plannedSessionDays: [], habits: [{ id: 'a', perWeek: 3 }], activity }))
    expect(goals[0]?.target).toBe(3)
  })

  it('asks nothing for Repos days (a rest is never a failure) and nothing already behind', () => {
    const restDays = [week(0), week(1), week(2), week(3), week(4), week(5)]
    const goals = proposeQuests(base({ restDays }))
    // Only Sunday is free: no session planned there, at most 1 lesson / 1 habit day.
    expect(goals.some((goal) => goal.kind === 'sessions')).toBe(false)
    expect(goals.every((goal) => goal.target <= 1)).toBe(true)
    // A midweek proposal counts what is done and the days left only.
    const mid = proposeQuests(
      base({
        today: week(3),
        plannedSessionDays: [week(0), week(2), week(4)],
        activity: { ...base().activity, sessionDays: [...past(3), week(0), week(2)] },
      }),
    )
    // 2 done + 1 planned left: at most 3 in the week; pace 3 -> 3.
    expect(mid.find((goal) => goal.kind === 'sessions')?.target).toBe(3)
  })

  it('does not count today twice once its session, lesson or habit is done', () => {
    const today = week(3)
    // Two sessions planned from Thursday (Thu, Fri), Thursday's already done, 2 done before.
    const done = [...past(5), week(0), week(2), today]
    const midweek = proposeQuests(
      base({
        today,
        plannedSessionDays: [week(0), week(2), today, week(4)],
        activity: { sessionDays: done, lessonDays: [...past(6), today], habitDays: { h1: [...past(6), today] } },
      }),
    )
    // 3 done + only Friday left = 4 at most (not 5).
    expect(midweek.find((goal) => goal.kind === 'sessions')?.target).toBe(4)
    // 1 lesson done today + Fri, Sat, Sun left = 4 at most, even with a fast pace.
    expect(midweek.find((goal) => goal.kind === 'lessons')?.target).toBe(4)
    expect(midweek.find((goal) => goal.kind === 'habit')?.target).toBe(4)
    // Today not done yet: it is still a day to do it.
    const notYet = proposeQuests(
      base({
        today,
        plannedSessionDays: [week(0), week(2), today, week(4)],
        activity: { sessionDays: [...past(5), week(0), week(2)], lessonDays: past(6), habitDays: { h1: past(6) } },
      }),
    )
    expect(notYet.find((goal) => goal.kind === 'sessions')?.target).toBe(4)
    expect(notYet.find((goal) => goal.kind === 'lessons')?.target).toBe(4)
  })

  it('has no goal on volume, weight or calories: the kinds are closed', () => {
    expect([...QUEST_KINDS]).toEqual(['sessions', 'lessons', 'habit'])
    for (const goal of proposeQuests(base())) expect(QUEST_KINDS).toContain(goal.kind)
  })
})

const goals: QuestGoal[] = [
  { kind: 'sessions', target: 3, ring: 'terre' },
  { kind: 'lessons', target: 4, ring: 'eau' },
  { kind: 'habit', target: 5, ring: 'terre', ref: 'h1' },
]
const activity = (over: Partial<QuestActivity> = {}): QuestActivity => ({
  sessionDays: [week(0), week(2), week(4)],
  lessonDays: [week(0), week(1), week(2), week(3)],
  habitDays: { h1: [week(0), week(1), week(2), week(3), week(4)] },
  ...over,
})

describe('progress is derived from the real week', () => {
  it('counts only the Monday-Sunday week of the quest', () => {
    const outside = activity({ sessionDays: [week(-1), week(0), week(7)] })
    expect(goalProgress(goals[0]!, outside, WEEK)).toMatchObject({ done: 1, reached: false, target: 3 })
    expect(goalProgress(goals[0]!, activity({ sessionDays: [week(6)] }), WEEK).done).toBe(1)
    expect(goalProgress(goals[0]!, activity({ sessionDays: [week(7)] }), WEEK).done).toBe(0)
  })

  it('counts a habit on distinct days, and caps the bar at the target', () => {
    const twice = activity({ habitDays: { h1: [week(0), week(0), week(1)] } })
    expect(goalProgress(goals[2]!, twice, WEEK)).toMatchObject({ done: 2, reached: false })
    const lots = activity({ lessonDays: Array.from({ length: 9 }, () => week(1)) })
    expect(goalProgress(goals[1]!, lots, WEEK)).toMatchObject({ done: 4, reached: true, ratio: 1 })
    expect(goalProgress(goals[2]!, activity({ habitDays: {} }), WEEK).done).toBe(0)
  })
})

describe('bonus and result', () => {
  it('pays 40 per goal reached, 3 of 3 is +120, in the ring of the majority', () => {
    const all = summarizeQuest(goals, activity(), WEEK)
    expect(all).toMatchObject({ reached: 3, total: 3, bonusXp: 120, ring: 'terre' })
    expect(QUEST_BONUS_PER_GOAL).toBe(40)
    const two = summarizeQuest(goals, activity({ sessionDays: [] }), WEEK)
    expect(two).toMatchObject({ reached: 2, bonusXp: 80, ring: 'terre' })
    // One Eau and one Terre: a tie goes to Terre.
    const tie = summarizeQuest(goals, activity({ habitDays: {} }), WEEK)
    expect(tie.ring).toBe('terre')
    // Eau alone wins its own ring.
    const eau = summarizeQuest(goals, activity({ sessionDays: [], habitDays: {} }), WEEK)
    expect(eau).toMatchObject({ reached: 1, bonusXp: 40, ring: 'eau' })
    expect(majorityRing(['eau', 'vide'])).toBe('terre')
    expect(majorityRing([])).toBeNull()
  })

  it('resolves a finished week once: done when all reached, failed otherwise', () => {
    const open = { weekStart: WEEK, goals, status: 'open' as const }
    expect(resolveQuest(open, activity(), '2026-12-13').resolve).toBe(false)
    expect(resolveQuest(open, activity(), '2026-12-14').resolve).toBe(false)
    const done = resolveQuest(open, activity(), '2026-12-15')
    expect(done).toMatchObject({ resolve: true, status: 'done', bonusXp: 120 })
    const partial = resolveQuest(open, activity({ lessonDays: [] }), '2026-12-20')
    expect(partial).toMatchObject({ resolve: true, status: 'failed', bonusXp: 80, reached: 2 })
    // Already resolved: nothing again, whatever the data says now.
    expect(resolveQuest({ ...open, status: 'done' }, activity(), '2026-12-20')).toMatchObject({
      resolve: false,
      status: 'done',
    })
  })

  it('a failed week costs nothing: no goal reached pays 0', () => {
    const result = resolveQuest({ weekStart: WEEK, goals, status: 'open' }, emptyActivity(), '2026-12-15')
    expect(result).toMatchObject({ resolve: true, status: 'failed', bonusXp: 0, ring: null })
  })

  it('never pays twice or lowers a granted bonus', () => {
    expect(questEventAmount(null, 80)).toBe(80)
    expect(questEventAmount(120, 40)).toBe(120)
    expect(questEventAmount(120, 120)).toBe(120)
  })

  it('the quest bonus is not a rule of a ring source (no XP_BASE entry)', () => {
    expect('quest' in XP_BASE).toBe(false)
    expect(questRulesListing()).toMatchObject({ bonusPerGoal: 40, maxGoals: 3, maxBonus: 120 })
  })
})

describe('Repos is never a failure', () => {
  const open = { weekStart: WEEK, goals, status: 'open' as const }
  it('sessions: planned sessions on a Repos day lower the target', () => {
    const rest = { restDays: [week(2), week(3)], plannedSessionDays: [week(0), week(2), week(4)] }
    // target 3, one planned session fell on a Repos day -> 2 are enough.
    const two = activity({ sessionDays: [week(0), week(4)] })
    expect(goalProgress(goals[0]!, two, WEEK, rest)).toMatchObject({ target: 2, reached: true, done: 2 })
    expect(goalProgress(goals[0]!, two, WEEK)).toMatchObject({ target: 3, reached: false })
    // A Repos day with no planned session changes nothing.
    expect(goalProgress(goals[0]!, two, WEEK, { ...rest, restDays: [week(3)] }).target).toBe(3)
  })

  it('lessons and habits: the target is at most the days that are not Repos', () => {
    const rest = { restDays: [week(0), week(1), week(2), week(3)], plannedSessionDays: [] }
    expect(goalProgress(goals[2]!, activity({ habitDays: { h1: [week(4), week(5), week(6)] } }), WEEK, rest)).toMatchObject({
      target: 3,
      reached: true,
    })
    // A target already under the free days is untouched.
    expect(goalProgress(goals[1]!, activity({ lessonDays: [] }), WEEK, rest).target).toBe(3)
    expect(goalProgress(goals[1]!, activity({ lessonDays: [] }), WEEK, { restDays: [week(0)], plannedSessionDays: [] }).target).toBe(4)
    // Repos days outside the week are ignored.
    expect(goalProgress(goals[1]!, activity(), WEEK, { restDays: [week(-1), week(8)], plannedSessionDays: [] }).target).toBe(4)
  })

  it('resolution honours Repos: a week partly at rest can be done', () => {
    const rest = { restDays: [week(2), week(3), week(4)], plannedSessionDays: [week(0), week(2), week(4)] }
    const small = activity({
      sessionDays: [week(0)],
      lessonDays: [week(0), week(1), week(5), week(6)],
      habitDays: { h1: [week(0), week(1), week(5), week(6)] },
    })
    // sessions 3-2=1 ok, lessons 4 ok (4 free days), habit 5 -> 4 free days ok.
    expect(resolveQuest(open, small, '2026-12-15', rest)).toMatchObject({ status: 'done', bonusXp: 120 })
    expect(resolveQuest(open, small, '2026-12-15').status).toBe('failed')
  })
})

describe('adding goals to the week', () => {
  it('keeps what is accepted, dedupes by kind and habit, and stops at three', () => {
    const a: QuestGoal = { kind: 'sessions', target: 3, ring: 'terre' }
    const b: QuestGoal = { kind: 'habit', target: 4, ring: 'terre', ref: 'h1' }
    const c: QuestGoal = { kind: 'habit', target: 2, ring: 'terre', ref: 'h2' }
    const d: QuestGoal = { kind: 'lessons', target: 3, ring: 'eau' }
    expect(goalKey(b)).not.toBe(goalKey(c))
    expect(mergeGoals([a], [{ ...a, target: 5 }, b])).toEqual([a, b])
    expect(mergeGoals([a, b], [c, d])).toEqual([a, b, c])
    expect(mergeGoals([], [a, b, c, d])).toHaveLength(3)
  })
})

describe('the boss', () => {
  const battle = { title: 'Mémoire', deadline: '2026-12-20', reward: 'un week-end', tasksTotal: 10, tasksDone: 4, won: false }
  const progress = summarizeQuest(goals, activity({ sessionDays: [] }), WEEK).progress

  it('a Feu battle is the boss: health falls with the steps and the goals reached', () => {
    const boss = bossFor({ battle, progress, today: '2026-12-09' })
    // (4 steps + 2 goals) of (10 + 3) = 46 % hit -> 54 % health.
    expect(boss).toMatchObject({ kind: 'battle', name: 'Mémoire', healthPct: 54, daysLeft: 11, won: false, reward: null })
    expect(bossFor({ battle, progress: [], today: '2026-12-09' })?.healthPct).toBe(60)
  })

  it('is bounded 0..100 and full when nothing is hit', () => {
    expect(bossFor({ battle: { ...battle, tasksDone: 0 }, progress: [], today: '2026-12-09' })?.healthPct).toBe(100)
    expect(bossFor({ battle: { ...battle, tasksTotal: 0, tasksDone: 0 }, progress: [], today: '2026-12-09' })?.healthPct).toBe(100)
    expect(bossFor({ battle: { ...battle, tasksDone: 30 }, progress, today: '2026-12-09' })?.healthPct).toBe(0)
  })

  it('shows the reward only when won, and pays nothing of its own (the battle already pays)', () => {
    const won = bossFor({ battle: { ...battle, won: true }, progress, today: '2026-12-09' })
    expect(won).toMatchObject({ healthPct: 0, won: true, reward: 'un week-end', extraXp: 0 })
    expect(BOSS_EXTRA_XP).toBe(0)
    expect(XP_BASE.battle_won.base).toBe(200)
    expect(bossFor({ battle, progress, today: '2026-12-09' })?.extraXp).toBe(0)
  })

  it('with no battle, the hardest accepted goal is the boss; with none, no boss', () => {
    const boss = bossFor({ battle: null, progress, today: '2026-12-09' })
    expect(boss).toMatchObject({ kind: 'goal', daysLeft: null, extraXp: 0 })
    expect(boss?.goal?.kind).toBe('habit') // target 5, the biggest
    expect(boss?.healthPct).toBe(0) // reached
    expect(bossFor({ battle: null, progress: [], today: '2026-12-09' })).toBeNull()
  })

  it('the duel ends on the battle deadline: days left can reach 0 or go below', () => {
    expect(bossFor({ battle, progress: [], today: '2026-12-20' })?.daysLeft).toBe(0)
    expect(bossFor({ battle, progress: [], today: '2026-12-22' })?.daysLeft).toBe(-2)
  })
})

// Story 31.7 follow-up — the week's intention orients the proposals.
describe('the intention leans the quest', () => {
  it('puts the intention ring first, same goals, same budget and sizes', () => {
    const plain = proposeQuests(base())
    expect(plain[0]!.ring).toBe('terre')
    const eau = proposeQuests(base({ focusRing: 'eau' }))
    expect(eau[0]).toMatchObject({ kind: 'lessons', ring: 'eau' })
    expect(eau).toHaveLength(plain.length)
    expect(eau.length).toBeLessThanOrEqual(QUEST_MAX_GOALS)
    const key = (goals: QuestGoal[]) => goals.map(goalKey).sort()
    expect(key(eau)).toEqual(key(plain))
    // Sizes are unchanged (pace cap and planning).
    for (const goal of eau) expect(goal.target).toBe(plain.find((one) => goalKey(one) === goalKey(goal))!.target)
  })

  it('leans to Terre with a session first, then still spreads over rings', () => {
    const goals = proposeQuests(base({ focusRing: 'terre' }))
    expect(goals[0]!.ring).toBe('terre')
    expect(goals[1]!.ring).toBe('eau')
  })

  it('changes nothing for a ring with no goal kind (Feu, Vent, Vide)', () => {
    for (const ring of ['feu', 'vent', 'vide'] as const) {
      expect(questFocusCovered(ring)).toBe(false)
      expect(QUEST_RING_KINDS[ring]).toEqual([])
      expect(proposeQuests(base({ focusRing: ring }))).toEqual(proposeQuests(base()))
    }
    expect(proposeQuests(base({ focusRing: null }))).toEqual(proposeQuests(base()))
    expect(questFocusCovered('eau')).toBe(true)
  })

  it('never invents a goal the real week cannot give', () => {
    // Nothing read in the last weeks for lessons: the Eau intention proposes no lesson.
    const goals = proposeQuests(base({ focusRing: 'eau', activity: { ...base().activity, lessonDays: [] } }))
    expect(goals.some((goal) => goal.kind === 'lessons')).toBe(false)
    expect(goals[0]!.ring).toBe('terre')
  })
})
