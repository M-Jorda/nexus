// Epic 31 (Story 31.4) — the weekly quest and the boss. Pure: the phone computes
// the proposals, the progress and the result from its own data, nothing here
// needs the PC or an AI. Every number is a STARTING VALUE, tuned by playing.
//
// Health first: a goal can only be about doing something (sessions the calendar
// plans, lessons read, a habit ticked). There is never a goal on volume, weight
// or calories, and a rest day of the programme (or a Repos day) is never counted
// as something to do, so it can never make a quest fail.

import { addDay, daySpan, mondayOf } from './xp-streak'
import type { XpRing } from './xp-rules'

// The only kinds of goal. Closed on purpose: no kind for volume, weight or food.
export const QUEST_KINDS = ['sessions', 'lessons', 'habit'] as const
export type QuestKind = (typeof QUEST_KINDS)[number]

// The ring a goal's bonus belongs to (the habit is part of the day's goals: Terre).
export const QUEST_KIND_RING: Record<QuestKind, XpRing> = {
  sessions: 'terre',
  lessons: 'eau',
  habit: 'terre',
}

// Which goal kinds belong to a ring (the ring of the week's intention, Story 31.7).
// Feu (battles: the boss already follows them), Vent (people, sources) and Vide
// (notes, dreams, journal) have NO quest goal kind: an intention on them leaves the
// proposals as they are, because a goal on them would be volume, not doing.
export const QUEST_RING_KINDS: Record<XpRing, readonly QuestKind[]> = {
  terre: ['sessions', 'habit'],
  eau: ['lessons'],
  feu: [],
  vent: [],
  vide: [],
}
// True when the ring can orient the quest (it has a goal kind).
export const questFocusCovered = (ring: XpRing | null | undefined): boolean =>
  !!ring && QUEST_RING_KINDS[ring].length > 0

// Accepted goals are at most this many; the phone proposes this many.
export const QUEST_MAX_GOALS = 3
// Bonus XP per accepted goal reached (3 of 3 = +120), granted once, after the week.
export const QUEST_BONUS_PER_GOAL = 40
// The pace is read over this many past weeks; a target never exceeds it by more
// than this (percent), except the floor of 1 so a goal stays possible.
export const QUEST_PACE_WEEKS = 4
export const QUEST_PACE_GROWTH_PCT = 20
// Nothing is asked above one a day.
export const QUEST_TARGET_MAX = 7
// The XP event the bonus is written as. Not a gain of a ring's day: it is exempt
// from the daily cap and does not make a day count for the streak.
export const QUEST_SOURCE = 'quest'
export const isQuestSource = (source: string): boolean => source === QUEST_SOURCE

// Boss: a quest goal reached weighs this many battle steps.
export const BOSS_GOAL_WEIGHT = 1
// Winning the boss pays nothing of its own: a battle won already pays
// XP_BASE.battle_won (Story 31.2), paying again here would be a double payment.
export const BOSS_EXTRA_XP = 0

export interface QuestGoal {
  kind: QuestKind
  target: number
  ring: XpRing
  // The habit's id for a `habit` goal.
  ref?: string
}

export type QuestStatus = 'open' | 'done' | 'failed'

// ---------------------------------------------------------------- weeks

// The Monday of the week a day belongs to (a week is Monday to Sunday).
export const questWeekOf = (day: string): string => mondayOf(day)
export const questWeekEnd = (weekStart: string): string => addDay(weekStart, 6)
// The week is over once its Sunday is behind us.
export const isQuestWeekOver = (weekStart: string, today: string): boolean => today > questWeekEnd(weekStart)
// A week is resolved from the Tuesday after it: Monday leaves room to tick or log
// the last things (a lesson, a habit) before the result is fixed.
export const QUEST_RESOLVE_AFTER_DAYS = 2
export const isQuestResolvable = (weekStart: string, today: string): boolean =>
  today >= addDay(questWeekEnd(weekStart), QUEST_RESOLVE_AFTER_DAYS)
// The day the bonus is written on: the Monday after (it shows as that day's gain).
export const questEventDay = (weekStart: string): string => addDay(weekStart, 7)

const inWeek = (day: string, weekStart: string): boolean => day >= weekStart && day <= questWeekEnd(weekStart)

// ---------------------------------------------------------------- activity

// What was done, as days: one entry per session / lesson, the distinct days a
// habit was ticked (by habit id). Read from the phone's ledger and habit logs.
export interface QuestActivity {
  sessionDays: string[]
  lessonDays: string[]
  habitDays: Record<string, string[]>
}

export const emptyActivity = (): QuestActivity => ({ sessionDays: [], lessonDays: [], habitDays: {} })

const countInRange = (days: readonly string[], from: string, to: string): number =>
  days.filter((day) => day >= from && day <= to).length

// Per-week pace over the QUEST_PACE_WEEKS weeks before `weekStart`.
export function weeklyPace(days: readonly string[], weekStart: string): number {
  const from = addDay(weekStart, -7 * QUEST_PACE_WEEKS)
  return countInRange(days, from, addDay(weekStart, -1)) / QUEST_PACE_WEEKS
}

// A sober target from the pace: at most +20 % over it (rounded down), at least 1
// so the goal stays possible, never above what the planning allows (`ceiling`).
// A ceiling under 1 means nothing can be asked: 0.
export function paceTarget(perWeek: number, ceiling: number): number {
  const cap = Math.min(Math.floor(ceiling), QUEST_TARGET_MAX)
  if (cap < 1) return 0
  const grown = Math.floor((perWeek * (100 + QUEST_PACE_GROWTH_PCT)) / 100 + 1e-9)
  return Math.min(Math.max(1, grown), cap)
}

// ---------------------------------------------------------------- proposals

export interface QuestHabit {
  id: string
  // A habit planned a few times a week asks no more than that.
  perWeek?: number | null
}

export interface QuestInput {
  weekStart: string
  today: string
  // The days of the week the calendar plans a session on.
  plannedSessionDays: readonly string[]
  habits: readonly QuestHabit[]
  activity: QuestActivity
  // Repos days: nothing is asked of them.
  restDays: readonly string[]
  // The ring of the week's intention (an item put forward, Story 31.7): the first
  // goal proposed leans toward it when it has one. Optional, never a constraint:
  // same budget, same pace cap, same size rules; a ring with no goal kind changes nothing.
  focusRing?: XpRing | null
}

interface Candidate {
  goal: QuestGoal
  // Lower first when everything else is equal.
  priority: number
}

// Up to QUEST_MAX_GOALS goals picked from the real week: different rings, then
// different kinds, when possible; the first one in the ring of the week's intention
// when a goal of that ring is possible. Never more than the planning allows, never
// more than ~+20 % over the pace of the last four weeks.
export function proposeQuests(input: QuestInput): QuestGoal[] {
  const { weekStart, today, activity } = input
  const end = questWeekEnd(weekStart)
  const from = today > weekStart ? today : weekStart
  const rest = new Set(input.restDays)
  const freeDays: string[] = []
  for (let day = from; day <= end; day = addDay(day, 1)) if (!rest.has(day)) freeDays.push(day)
  const done = (days: readonly string[]): number => countInRange(days, weekStart, end)
  // The days still to do something on: today only counts when it is not already
  // done (what is done today is in `done`, never counted twice).
  const daysLeft = (days: readonly string[]): number => freeDays.filter((day) => day !== today || !days.includes(today)).length
  const candidates: Candidate[] = []

  const planned = input.plannedSessionDays.filter(
    (day) => freeDays.includes(day) && (day !== today || !activity.sessionDays.includes(today)),
  ).length
  const sessionsDone = done(activity.sessionDays)
  if (planned > 0) {
    const target = paceTarget(weeklyPace(activity.sessionDays, weekStart), sessionsDone + planned)
    if (target > sessionsDone) {
      candidates.push({ goal: { kind: 'sessions', target, ring: QUEST_KIND_RING.sessions }, priority: 0 })
    }
  }

  const lessonsPace = weeklyPace(activity.lessonDays, weekStart)
  const lessonsDone = done(activity.lessonDays)
  if (lessonsPace > 0) {
    const target = paceTarget(lessonsPace, lessonsDone + daysLeft(activity.lessonDays))
    if (target > lessonsDone) {
      candidates.push({ goal: { kind: 'lessons', target, ring: QUEST_KIND_RING.lessons }, priority: 1 })
    }
  }

  const habits = input.habits
    .map((habit) => {
      const days = [...new Set(activity.habitDays[habit.id] ?? [])]
      return { habit, days, pace: weeklyPace(days, weekStart) }
    })
    .filter((one) => one.pace > 0)
    .sort((a, b) => b.pace - a.pace || (a.habit.id < b.habit.id ? -1 : 1))
  habits.forEach((one, index) => {
    const habitDone = done(one.days)
    const planning = one.habit.perWeek && one.habit.perWeek > 0 ? one.habit.perWeek : QUEST_TARGET_MAX
    const target = paceTarget(one.pace, Math.min(planning, habitDone + daysLeft(one.days)))
    if (target > habitDone) {
      candidates.push({
        goal: { kind: 'habit', target, ring: QUEST_KIND_RING.habit, ref: one.habit.id },
        priority: 2 + index,
      })
    }
  })

  const picked: QuestGoal[] = []
  const left = [...candidates]
  while (picked.length < QUEST_MAX_GOALS && left.length > 0) {
    const ringsUsed = new Set(picked.map((goal) => goal.ring))
    const kindsUsed = new Set(picked.map((goal) => goal.kind))
    // Only the first pick leans: the rest still spreads over rings and kinds.
    const lean = (one: Candidate): number => (picked.length === 0 && one.goal.ring === input.focusRing ? 0 : 1)
    left.sort(
      (a, b) =>
        lean(a) - lean(b) ||
        Number(ringsUsed.has(a.goal.ring)) - Number(ringsUsed.has(b.goal.ring)) ||
        Number(kindsUsed.has(a.goal.kind)) - Number(kindsUsed.has(b.goal.kind)) ||
        a.priority - b.priority,
    )
    picked.push(left.shift()!.goal)
  }
  return picked
}

// A goal's identity inside a week: its kind and, for a habit, which one.
export const goalKey = (goal: QuestGoal): string => `${goal.kind}:${goal.ref ?? ''}`

// Adds goals to a week's accepted ones: a goal already there (same kind and
// habit) is kept as it is, and there are never more than QUEST_MAX_GOALS.
export function mergeGoals(existing: readonly QuestGoal[], incoming: readonly QuestGoal[]): QuestGoal[] {
  const merged = [...existing]
  for (const goal of incoming) {
    if (merged.length >= QUEST_MAX_GOALS) break
    if (!merged.some((one) => goalKey(one) === goalKey(goal))) merged.push(goal)
  }
  return merged
}

// ---------------------------------------------------------------- progress

// What Repos and the calendar say about the week, so a rest is never a failure:
// the Repos days, and the sessions the calendar planned.
export interface QuestRest {
  restDays: readonly string[]
  plannedSessionDays: readonly string[]
}

export interface GoalProgress {
  goal: QuestGoal
  done: number
  target: number
  reached: boolean
  // 0..1, for a bar.
  ratio: number
}

// Derived every time from the ledger and the habit logs, never stored.
// With `rest`, the target shrinks by what Repos took away: sessions by the planned
// ones that fall on a Repos day, lessons and habits to the days that are not Repos
// (the target can reach 0: a week of Repos asks nothing).
export function goalProgress(
  goal: QuestGoal,
  activity: QuestActivity,
  weekStart: string,
  rest?: QuestRest,
): GoalProgress {
  const days =
    goal.kind === 'sessions'
      ? activity.sessionDays
      : goal.kind === 'lessons'
        ? activity.lessonDays
        : [...new Set(goal.ref ? (activity.habitDays[goal.ref] ?? []) : [])]
  const count = days.filter((day) => inWeek(day, weekStart)).length
  const resting = new Set((rest?.restDays ?? []).filter((day) => inWeek(day, weekStart)))
  let target = Math.max(1, goal.target)
  if (rest && goal.kind === 'sessions') {
    const lost = new Set(rest.plannedSessionDays.filter((day) => resting.has(day))).size
    target = Math.max(0, target - lost)
  } else if (rest) {
    target = Math.max(0, Math.min(target, 7 - resting.size))
  }
  return {
    goal,
    done: Math.min(count, target),
    target,
    reached: count >= target,
    ratio: target === 0 ? 1 : Math.min(1, count / target),
  }
}

// The ring with most reached goals; a tie goes to Terre.
export function majorityRing(rings: readonly XpRing[]): XpRing | null {
  if (rings.length === 0) return null
  const counts = new Map<XpRing, number>()
  for (const ring of rings) counts.set(ring, (counts.get(ring) ?? 0) + 1)
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1])
  const [first, second] = ranked
  return !second || first![1] > second[1] ? first![0] : 'terre'
}

export interface QuestSummary {
  progress: GoalProgress[]
  reached: number
  total: number
  bonusXp: number
  ring: XpRing | null
}

export function summarizeQuest(
  goals: readonly QuestGoal[],
  activity: QuestActivity,
  weekStart: string,
  rest?: QuestRest,
): QuestSummary {
  const progress = goals.map((goal) => goalProgress(goal, activity, weekStart, rest))
  const reached = progress.filter((one) => one.reached)
  return {
    progress,
    reached: reached.length,
    total: goals.length,
    bonusXp: reached.length * QUEST_BONUS_PER_GOAL,
    ring: majorityRing(reached.map((one) => one.goal.ring)),
  }
}

export interface QuestResolution extends QuestSummary {
  // False when there is nothing to do now: already resolved, or the week is not over.
  resolve: boolean
  status: QuestStatus
}

// The result of a quest, once, from the Tuesday after its week. `done` means every accepted
// goal was reached; anything less is `failed` — which costs nothing, a partial
// week still pays its reached goals. Idempotent: a quest that is not `open` is
// never resolved again.
export function resolveQuest(
  quest: { weekStart: string; goals: readonly QuestGoal[]; status: QuestStatus },
  activity: QuestActivity,
  today: string,
  rest?: QuestRest,
): QuestResolution {
  const summary = summarizeQuest(quest.goals, activity, quest.weekStart, rest)
  if (quest.status !== 'open' || !isQuestResolvable(quest.weekStart, today)) {
    return { ...summary, resolve: false, status: quest.status }
  }
  const complete = summary.total > 0 && summary.reached === summary.total
  return { ...summary, resolve: true, status: complete ? 'done' : 'failed' }
}

// The amount to write for a quest's bonus event: an event already in the ledger
// keeps its amount (a removed or changed quest never lowers a granted bonus, and
// a second pass never pays twice).
export function questEventAmount(existing: number | null, computed: number): number {
  return existing ?? computed
}

// ---------------------------------------------------------------- boss

export interface BossBattle {
  title: string
  deadline: string
  reward: string | null
  tasksTotal: number
  tasksDone: number
  won: boolean
}

export interface Boss {
  kind: 'battle' | 'goal'
  // The battle's own title for a battle; for a goal, UI words it from `goal`.
  name: string | null
  goal: QuestGoal | null
  // 100 = untouched, 0 = beaten.
  healthPct: number
  // Days to the battle's deadline (the duel's end), null for a goal.
  daysLeft: number | null
  won: boolean
  // Shown only when won.
  reward: string | null
  // What beating it pays by itself: nothing (the battle's victory already pays).
  extraXp: number
}

const clampPct = (value: number): number => Math.max(0, Math.min(100, Math.round(value)))

// The boss of the week. A Feu battle is the boss: its health falls with the
// steps done and the week's accepted goals reached. With no battle, the hardest
// accepted goal (the biggest target) is the boss, its health falling with its
// own progress; with neither, no boss.
export function bossFor(input: {
  battle: BossBattle | null
  progress: readonly GoalProgress[]
  today: string
}): Boss | null {
  const { battle, progress, today } = input
  if (battle) {
    const reached = progress.filter((one) => one.reached).length
    const weight = BOSS_GOAL_WEIGHT
    const whole = battle.tasksTotal + weight * progress.length
    const hit = battle.tasksDone + weight * reached
    return {
      kind: 'battle',
      name: battle.title,
      goal: null,
      healthPct: battle.won ? 0 : whole > 0 ? clampPct(100 - (100 * hit) / whole) : 100,
      daysLeft: daySpan(today, battle.deadline),
      won: battle.won,
      reward: battle.won ? battle.reward : null,
      extraXp: BOSS_EXTRA_XP,
    }
  }
  const order: Record<QuestKind, number> = { sessions: 0, habit: 1, lessons: 2 }
  const hardest = [...progress].sort(
    (a, b) => b.goal.target - a.goal.target || order[a.goal.kind] - order[b.goal.kind],
  )[0]
  if (!hardest) return null
  return {
    kind: 'goal',
    name: null,
    goal: hardest.goal,
    healthPct: clampPct(100 - hardest.ratio * 100),
    daysLeft: null,
    won: hardest.reached,
    reward: null,
    extraXp: BOSS_EXTRA_XP,
  }
}

// ---------------------------------------------------------------- listing

// The quest's rules as the "Comment gagner de l'XP" screen shows them, from the
// constants above (never typed twice).
export function questRulesListing() {
  return {
    maxGoals: QUEST_MAX_GOALS,
    bonusPerGoal: QUEST_BONUS_PER_GOAL,
    maxBonus: QUEST_MAX_GOALS * QUEST_BONUS_PER_GOAL,
    paceWeeks: QUEST_PACE_WEEKS,
    paceGrowthPct: QUEST_PACE_GROWTH_PCT,
  }
}
