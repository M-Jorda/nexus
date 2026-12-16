import type { PersonalInfo, WorkoutSet } from './entities'

// Mel, 2026-10-17 — the coach's points 3, 4 and 5: the records and the long
// stalls of an exercise (computed, never guessed by the AI), the week's sets
// per muscle against a target, and the week's priorities read by the Sunday
// review. Pure, shared by the phone and the PC.

// One point per session: its best set's value (apps/mobile progression.ts
// buildProgress — 1RM estimé, reps, hold, pace), oldest first.
export interface ProgressMark {
  workoutId: string
  date: string
  value: number
}

// A pace is better lower; anything else higher.
const beats = (a: number, b: number, lowerIsBetter: boolean) => (lowerIsBetter ? a < b : a > b)

// The session beats every earlier one (at least one earlier: the first
// session is not a record). `previous`: the best before it.
export function recordOf(
  marks: readonly ProgressMark[],
  workoutId: string,
  lowerIsBetter = false,
): { value: number; previous: number } | null {
  const index = marks.findIndex((mark) => mark.workoutId === workoutId)
  if (index <= 0) return null
  const earlier = marks.slice(0, index).map((mark) => mark.value)
  const previous = lowerIsBetter ? Math.min(...earlier) : Math.max(...earlier)
  const value = marks[index]!.value
  return beats(value, previous, lowerIsBetter) ? { value, previous } : null
}

// A stall: no new best for STALL_SESSIONS sessions or more, over
// STALL_DAYS days or more (a short dip is normal; a month flat is a signal).
export const STALL_SESSIONS = 4
export const STALL_DAYS = 21

const dayNumber = (key: string) => Date.parse(`${key}T00:00:00Z`) / 86_400_000

// `since`: the session of the last best; `sessions`: how many came after
// without beating it.
export function stagnationOf(
  marks: readonly ProgressMark[],
  lowerIsBetter = false,
): { since: string; best: number; sessions: number; days: number } | null {
  if (marks.length < STALL_SESSIONS + 1) return null
  let bestIndex = 0
  marks.forEach((mark, index) => {
    if (beats(mark.value, marks[bestIndex]!.value, lowerIsBetter)) bestIndex = index
  })
  const sessions = marks.length - 1 - bestIndex
  const days = dayNumber(marks[marks.length - 1]!.date) - dayNumber(marks[bestIndex]!.date)
  if (sessions < STALL_SESSIONS || days < STALL_DAYS) return null
  return { since: marks[bestIndex]!.date, best: marks[bestIndex]!.value, sessions, days }
}

// Working sets per muscle in 7 days (a primary muscle 1 per set, a
// secondary ½): 10 to 20 is the usual range to build muscle; under it the
// muscle only keeps, over it recovery suffers.
export const WEEK_SETS = { low: 10, high: 20 } as const

export type WeekSetsLevel = 'under' | 'in' | 'over'

export function weekSetsLevel(sets: number, target: { low: number; high: number } = WEEK_SETS): WeekSetsLevel {
  return sets < target.low ? 'under' : sets > target.high ? 'over' : 'in'
}

// Mel, 2026-10-21 — « par rapport à quoi ? » : the 10–20 moved for Mel. The
// top comes down in a deficit (less to recover with) and after hard
// soreness, down again when the muscle's exercises stall, up when they all
// progress (the body takes the volume). Each change says why.
export const DEFICIT_KCAL = 300
const DEFICIT_CUT = 4
export const SORE_LEVEL = 2
const SORE_CUT = 2
const STALL_CUT = 2
const PROGRESS_LIFT = 4
const MIN_HIGH = 12

export type MuscleTrend = 'progress' | 'stall' | null

export interface WeekSetsContext {
  // Mean daily intake − expenditure of the week's logged days (negative: a
  // deficit); null when not enough was logged.
  balanceKcal: number | null
  // Soreness (0–3) of the week's sessions that noted it.
  soreness: readonly number[]
}

export interface WeekSetsTarget {
  low: number
  high: number
  reasons: string[]
}

export function personalWeekSets(context: WeekSetsContext, trend: MuscleTrend = null): WeekSetsTarget {
  let high: number = WEEK_SETS.high
  const reasons: string[] = []
  if (context.balanceKcal !== null && context.balanceKcal <= -DEFICIT_KCAL) {
    high -= DEFICIT_CUT
    reasons.push(`déficit d'environ ${Math.round(-context.balanceKcal / 50) * 50} kcal/j : tu récupères moins`)
  }
  if (context.soreness.length > 0) {
    const mean = context.soreness.reduce((sum, value) => sum + value, 0) / context.soreness.length
    if (mean >= SORE_LEVEL) {
      high -= SORE_CUT
      reasons.push('courbatures fortes cette semaine')
    }
  }
  if (trend === 'stall') {
    high -= STALL_CUT
    reasons.push('ses exercices stagnent')
  } else if (trend === 'progress') {
    high += PROGRESS_LIFT
    reasons.push('tu progresses : ton corps encaisse')
  }
  return { low: WEEK_SETS.low, high: Math.max(MIN_HIGH, high), reasons }
}

// ── The session's victories (Mel, 2026-10-21) ──
// « si je n'augmente pas les séries ou le poids, j'ai l'impression de
// stagner »: beside the records, what a session did better than every one
// before without being one — more reps at a weight (or heavier), more reps
// or time in all.

export type VictorySet = Pick<WorkoutSet, 'reps' | 'weightKg' | 'durationSec'>

const lifted = (set: VictorySet) => set.reps !== null && set.reps >= 1 && set.weightKg !== null && set.weightKg > 0

// The heaviest set of the session done for more reps than any earlier set
// at that weight or more; `previous`: that earlier best.
export function repsAtWeightBest(
  session: readonly VictorySet[],
  earlier: ReadonlyArray<readonly VictorySet[]>,
): { weightKg: number; reps: number; previous: number } | null {
  const before = earlier.flat().filter(lifted)
  if (before.length === 0) return null
  let best: { weightKg: number; reps: number; previous: number } | null = null
  for (const set of session.filter(lifted)) {
    const atLeast = before.filter((other) => other.weightKg! >= set.weightKg!).map((other) => other.reps!)
    // Never lifted this heavy before: a weight record, not a reps one.
    if (atLeast.length === 0) continue
    const previous = Math.max(...atLeast)
    if (set.reps! > previous && (!best || set.weightKg! > best.weightKg)) {
      best = { weightKg: set.weightKg!, reps: set.reps!, previous }
    }
  }
  return best
}

// The session's total reps (or seconds) over every earlier session's.
export function totalBest(
  kind: 'reps' | 'duration',
  session: readonly VictorySet[],
  earlier: ReadonlyArray<readonly VictorySet[]>,
): { total: number; previous: number } | null {
  const total = (sets: readonly VictorySet[]) =>
    sets.reduce((sum, set) => sum + ((kind === 'reps' ? set.reps : set.durationSec) ?? 0), 0)
  const previous = Math.max(0, ...earlier.map(total))
  const now = total(session)
  return earlier.length > 0 && previous > 0 && now > previous ? { total: now, previous } : null
}

// A stall read with the calorie balance: in a deficit, holding one's
// numbers while losing weight is the goal, not a sign to change anything.
export function inDeficit(balanceKcal: number | null): boolean {
  return balanceKcal !== null && balanceKcal <= -DEFICIT_KCAL
}

export function stallAdvice(balanceKcal: number | null): string {
  return inDeficit(balanceKcal)
    ? "Tu es en déficit : tenir tes perfs en perdant du poids, c'est déjà réussir. Rien à changer tant que la fatigue ne s'installe pas."
    : 'Une semaine plus légère ou une variante relance souvent la progression.'
}

// ── A routine's progress, all exercises (Mel, 2026-10-21) ──
// Each session's step is the mean change of its exercises against their own
// last session (any routine, kg, reps, time or pace alike), and a routine's
// level the sum of its sessions' steps: an exercise added or dropped neither
// lifts nor sinks the line, and bodyweight work counts.

// One exercise's change is kept within this (a typing slip is not a leap).
// Mel, 2026-11-02 — 50 let one shorter warm-up sink a whole session (−4,5
// points on 23/10, with every lift up).
export const STEP_CAP_PERCENT = 15

// What is not a performance to beat: warming up, stretching, and the skills
// practised for a while rather than to a maximum.
const NOT_A_PERFORMANCE = /[ée]chauff|warm.?up|[ée]tirement|stretch|mobilit[ée]|handstand|[ée]quilibre/i
export function countsInProgress(exerciseName: string): boolean {
  return !NOT_A_PERFORMANCE.test(exerciseName)
}

export interface SessionMarks {
  id: string
  routine: string
  // Each exercise's best of the session (ProgressMark values).
  marks: ReadonlyArray<{ exerciseId: string; value: number; lowerIsBetter: boolean }>
}

// `sessions` oldest first. Returns each session's level (% since its
// routine's first session; the first is 0).
export function chainedProgress(sessions: readonly SessionMarks[]): Map<string, number> {
  const last = new Map<string, number>()
  const level = new Map<string, number>()
  const levels = new Map<string, number>()
  for (const session of sessions) {
    const steps: number[] = []
    for (const mark of session.marks) {
      const before = last.get(mark.exerciseId)
      if (before !== undefined && before > 0 && mark.value > 0) {
        const change = (mark.lowerIsBetter ? before / mark.value - 1 : mark.value / before - 1) * 100
        steps.push(Math.max(-STEP_CAP_PERCENT, Math.min(STEP_CAP_PERCENT, change)))
      }
      if (mark.value > 0) last.set(mark.exerciseId, mark.value)
    }
    const step = steps.length > 0 ? steps.reduce((sum, value) => sum + value, 0) / steps.length : 0
    const now = levels.has(session.routine) ? levels.get(session.routine)! + step : 0
    levels.set(session.routine, now)
    level.set(session.id, now)
  }
  return level
}

// A routine's trend: the mean of its points in the last 4 weeks against the
// 4 before, in % (null without points in both).
export function fourWeekChange(points: ReadonlyArray<{ date: string; value: number }>, today: string): number | null {
  const day = (key: string) => Date.parse(`${key}T00:00:00Z`) / 86_400_000
  const age = (key: string) => day(today) - day(key)
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  const recent = points.filter((point) => age(point.date) >= 0 && age(point.date) < 28).map((point) => point.value)
  const before = points.filter((point) => age(point.date) >= 28 && age(point.date) < 56).map((point) => point.value)
  if (recent.length === 0 || before.length === 0) return null
  const base = mean(before)
  return base === 0 ? null : ((mean(recent) - base) / Math.abs(base)) * 100
}

// ── The week's priorities (Cap) ──

export type WeekPrioritySet = { week: string; items: string[] }

// From Saturday on, Cap asks for the next week's: the week before is kept
// (`previousWeekPriorities`), so the Sunday review still reads the ones it
// is about.
export function withWeekPriorities(
  info: Pick<PersonalInfo, 'weekPriorities' | 'previousWeekPriorities'> | null | undefined,
  next: WeekPrioritySet | null,
): { weekPriorities: WeekPrioritySet | null; previousWeekPriorities: WeekPrioritySet | null } {
  const current = info?.weekPriorities ?? null
  const previous = info?.previousWeekPriorities ?? null
  const kept = current && next && current.week < next.week ? current : previous
  return {
    weekPriorities: next,
    previousWeekPriorities: kept && next && kept.week >= next.week ? null : kept,
  }
}

export function prioritiesOfWeek(
  info: Pick<PersonalInfo, 'weekPriorities' | 'previousWeekPriorities'> | null | undefined,
  monday: string,
): string[] {
  for (const set of [info?.weekPriorities, info?.previousWeekPriorities]) {
    if (set && set.week === monday) return set.items
  }
  return []
}

// The Sunday review's lines: the week's priorities, the tasks done (their
// titles, so the AI can tell what moved), and the next week's if set.
export function prioritiesLineOf(
  who: string,
  week: readonly string[],
  tasksDone: readonly string[],
  next: readonly string[],
): string | null {
  const lines: string[] = []
  if (week.length > 0) {
    lines.push(
      `Priorités que ${who} s'était fixées pour cette semaine (Cap) : ${week.map((item, i) => `${i + 1}. ${item}`).join(' ; ')}.`,
    )
    if (tasksDone.length > 0) {
      lines.push(`Tâches faites cette semaine : ${tasksDone.slice(0, 20).join(' ; ')}.`)
    }
    lines.push(
      `Dis dans wins ou improve où en est chaque priorité, d'après les tâches faites et les projets — sans rien inventer : si rien ne permet de le savoir, invite ${who} dans tip à faire le point dessus.`,
    )
  }
  if (next.length > 0) {
    lines.push(
      `Priorités déjà fixées pour la semaine prochaine : ${next.join(' ; ')}. Relie tip à l'une d'elles.`,
    )
  }
  return lines.length > 0 ? lines.join('\n') : null
}
