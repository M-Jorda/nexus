// Story 30.5 — the session recap: what a finished session did against the last
// one of the same name. Pure, computed on the phone, offline.

import type { Exercise, MuscleId, WorkoutExercise, WorkoutLog, WorkoutSet } from './entities'
import {
  bestHoldPoints,
  entryCountsInProgress,
  excludedFromProgress,
  sectionMode,
} from './session-sections'
import { STEP_CAP_PERCENT } from './training-insights'

// ── The session compared with ──

type Dated = Pick<WorkoutLog, 'id' | 'name' | 'date' | 'createdAt' | 'startedAt' | 'endedAt'> & {
  exercises: ReadonlyArray<{
    section?: string | null
    sets: ReadonlyArray<{ completedAt: string | null }>
  }>
}

// The latest finished session of the same name before this one (date, then
// creation). One where nothing was done beyond warm-up and stretches says
// nothing: passed over.
export function previousSessionOf<S extends Dated>(
  sessions: readonly S[],
  current: Pick<WorkoutLog, 'id' | 'name' | 'date' | 'createdAt'>,
): S | null {
  let latest: S | null = null
  for (const session of sessions) {
    if (session.id === current.id || session.name !== current.name) continue
    // Running: not finished.
    if (session.startedAt !== null && session.endedAt === null) continue
    if (!isBefore(session, current)) continue
    const trained = session.exercises.some(
      (entry) =>
        sectionMode(entry.section) !== 'list' &&
        entry.sets.some((set) => set.completedAt !== null),
    )
    if (!trained) continue
    if (!latest || isBefore(latest, session)) latest = session
  }
  return latest
}

function isBefore(
  a: { date: string; createdAt: string },
  b: { date: string; createdAt: string },
): boolean {
  return a.date < b.date || (a.date === b.date && a.createdAt < b.createdAt)
}

// ── An exercise against itself ──

// Mel, 2026-10-23 — « j'ai changé le mouvement » (Expliquer au coach): the
// latest day the movement changed, from which the sessions compare.
export function movementChangedOn(exercise: Pick<Exercise, 'coachNotes'>): string | null {
  const days = (exercise.coachNotes ?? []).flatMap((note) =>
    note.movementChangedOn ? [note.movementChangedOn] : [],
  )
  return days.length ? days.sort().at(-1)! : null
}

// The best done set of these, within one variant, as the records and curves
// pick it (the app's buildProgress); null when none says anything.
export type BestSet = (
  trackingType: Exercise['trackingType'],
  sets: WorkoutSet[],
  variant: string | null,
) => { value: number; set: WorkoutSet } | null

const doneSets = (sets: readonly WorkoutSet[]) => sets.filter((set) => set.completedAt !== null)

// Skill work: the longest hold, whatever the type or variant (as its curve).
function bestHold(sets: readonly WorkoutSet[]): { value: number; set: WorkoutSet } | null {
  const [point] = bestHoldPoints([
    { workoutId: '', date: '', createdAt: '', sets: doneSets(sets) },
  ])
  return point ? { value: point.value, set: point.bestSet } : null
}

// The change in % (positive: better; a pace is better lower), or null when the
// two cannot be compared. The normal sets first, else a variant both have.
function changeBetween(
  trackingType: Exercise['trackingType'],
  skill: boolean,
  now: WorkoutSet[],
  before: WorkoutSet[],
  best: BestSet,
): number | null {
  const variants = skill
    ? [null]
    : [...new Set(doneSets(now).map((set) => set.variant ?? null))].sort(
        (a, b) => Number(a !== null) - Number(b !== null),
      )
  const lowerIsBetter = !skill && trackingType === 'DISTANCE'
  for (const variant of variants) {
    const today = skill ? bestHold(now) : best(trackingType, now, variant)
    const last = skill ? bestHold(before) : best(trackingType, before, variant)
    if (!today || !last || today.value <= 0 || last.value <= 0) continue
    const change =
      (lowerIsBetter ? last.value / today.value - 1 : today.value / last.value - 1) * 100
    // An assistance is a negative load: as many reps (or more) with more help
    // is not shown as holding, even less as progress.
    const load = today.set.weightKg ?? 0
    if (load < 0 && load < (last.set.weightKg ?? 0) && Math.round(change) >= 0) return null
    return change
  }
  return null
}

type Entry = Pick<WorkoutExercise, 'section' | 'sets'> & { exercise: Exercise }

// One value per exercise and way of doing it: skill work apart from training.
export function comparisonKey(entry: Pick<Entry, 'section' | 'exercise'>): string {
  return `${entry.exercise.id}:${sectionMode(entry.section)}`
}

function setsByKey(entries: readonly Entry[]): Map<string, { entry: Entry; sets: WorkoutSet[] }> {
  const result = new Map<string, { entry: Entry; sets: WorkoutSet[] }>()
  for (const entry of entries) {
    const key = comparisonKey(entry)
    const known = result.get(key)
    if (known) known.sets.push(...entry.sets)
    else result.set(key, { entry, sets: [...entry.sets] })
  }
  return result
}

// The change of each exercise of this session found in the compared one, by
// comparisonKey. Warm-up and stretches are never compared.
export function exerciseChanges(
  current: { date: string; exercises: readonly Entry[] },
  previous: { date: string; exercises: readonly Entry[] },
  best: BestSet,
): Map<string, number> {
  const before = setsByKey(previous.exercises)
  const changes = new Map<string, number>()
  for (const [key, { entry, sets }] of setsByKey(current.exercises)) {
    const mode = sectionMode(entry.section)
    const other = before.get(key)
    if (mode === 'list' || !other) continue
    const since = movementChangedOn(entry.exercise)
    if (since && (previous.date < since || current.date < since)) continue
    const change = changeBetween(
      entry.exercise.trackingType,
      mode === 'skill',
      sets,
      other.sets,
      best,
    )
    if (change !== null) changes.set(key, change)
  }
  return changes
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

// A line's change: an exercise's own, a superset's the mean of its members'.
export function blockChange(
  block: ReadonlyArray<Pick<Entry, 'section' | 'exercise'>>,
  changes: ReadonlyMap<string, number>,
): number | null {
  const found = block.flatMap((entry) => {
    const change = changes.get(comparisonKey(entry))
    return change === undefined ? [] : [change]
  })
  return found.length > 0 ? mean(found) : null
}

export type ChangeTrend = 'up' | 'same' | 'down'

// `percent`: the change in whole %, without its sign.
export function trendOf(change: number): { trend: ChangeTrend; percent: number } {
  const rounded = Math.round(change)
  return { trend: rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'same', percent: Math.abs(rounded) }
}

// The session's verdict, as chainedProgress rates a step: the mean of the
// exercise changes, each capped, of those that count in progress. Null when
// none compares.
export function sessionVerdict(
  entries: ReadonlyArray<Pick<Entry, 'section' | 'exercise'>>,
  changes: ReadonlyMap<string, number>,
): number | null {
  const steps = new Map<string, number>()
  for (const entry of entries) {
    const key = comparisonKey(entry)
    const change = changes.get(key)
    if (change === undefined || !entryCountsInProgress(entry.section, entry.exercise.name)) continue
    steps.set(key, Math.max(-STEP_CAP_PERCENT, Math.min(STEP_CAP_PERCENT, change)))
  }
  return steps.size > 0 ? mean([...steps.values()]) : null
}

// A pair of bars, as shares of the longer one: last time, then today.
export function barShares(change: number): { before: number; now: number } {
  const now = Math.max(0, 1 + change / 100)
  const longest = Math.max(1, now)
  return { before: 1 / longest, now: now / longest }
}

// ── The session's totals ──

// Done sets and the load moved (Σ reps × load; an assistance is not lifted),
// warm-up and stretches left out.
export function sessionTotals(entries: ReadonlyArray<Pick<Entry, 'section' | 'sets'>>): {
  sets: number
  volumeKg: number
} {
  const done = entries
    .filter((entry) => sectionMode(entry.section) !== 'list')
    .flatMap((entry) =>
      doneSets(entry.sets).map((set) => ({ set, standard: !excludedFromProgress(entry.section) })),
    )
  return {
    sets: done.length,
    // In skill work `reps` counts attempts, not repetitions of a load.
    volumeKg: done.reduce(
      (sum, { set, standard }) =>
        sum + (standard ? (set.reps ?? 0) * Math.max(0, set.weightKg ?? 0) : 0),
      0,
    ),
  }
}

// The muscles of what was done, warm-up and stretches left out; a muscle
// primary once is not repeated as secondary.
export function workedMuscles(entries: readonly Entry[]): {
  primary: MuscleId[]
  secondary: MuscleId[]
} {
  const primary = new Set<MuscleId>()
  const secondary = new Set<MuscleId>()
  for (const entry of entries) {
    if (sectionMode(entry.section) === 'list' || doneSets(entry.sets).length === 0) continue
    for (const muscle of entry.exercise.muscles?.primary ?? []) primary.add(muscle)
    for (const muscle of entry.exercise.muscles?.secondary ?? []) secondary.add(muscle)
  }
  return {
    primary: [...primary],
    secondary: [...secondary].filter((muscle) => !primary.has(muscle)),
  }
}

// Whether these sets read as one line (« 4 × 8 · 5 kg »).
export function setsAlike(sets: readonly WorkoutSet[]): boolean {
  const of = (set: WorkoutSet) =>
    JSON.stringify([
      set.reps,
      set.weightKg,
      set.durationSec,
      set.distanceM,
      set.elevationM,
      set.variant ?? null,
      set.holdSec ?? null,
    ])
  return sets.length > 0 && sets.every((set) => of(set) === of(sets[0]!))
}
