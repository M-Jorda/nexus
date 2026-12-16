// Epic 32 (Story 32.1) — what Mel decides about one exercise, and what its
// history says. Pure: the phone reads and writes them, the API only stores the
// JSON, so both sides share the same rules (nothing is validated twice by hand).

import { ExerciseTrackingType } from './enums'

// ── Settings ──

export const EXERCISE_EQUIPMENT = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'bodyweight',
  'band',
  'kettlebell',
  'other',
] as const
export type ExerciseEquipment = (typeof EXERCISE_EQUIPMENT)[number]

// The unit a load of this exercise is shown in; absent: the app's own (Réglages).
export type ExerciseLoadUnit = 'kg' | 'lb'

export const DEFAULT_SETS_MAX = 20
export const DEFAULT_REPS_MAX = 100

// Rest between sets and "archived" already live on the exercise itself
// (`restSeconds`, `archived`); the rest is kept here, in one JSON column.
export interface ExerciseSettings {
  equipment?: ExerciseEquipment | null
  loadUnit?: ExerciseLoadUnit | null
  defaultSets?: number | null
  defaultReps?: number | null
  favourite?: boolean
}

const isEquipment = (value: unknown): value is ExerciseEquipment =>
  typeof value === 'string' && (EXERCISE_EQUIPMENT as readonly string[]).includes(value)

const boundedInt = (value: unknown, max: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max ? value : null

// What a stored value may hold: anything unknown or out of bounds is dropped;
// nothing left to say is null (so an exercise without settings stays without).
export function normalizeExerciseSettings(raw: unknown): ExerciseSettings | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const result: ExerciseSettings = {}
  if (isEquipment(value.equipment)) result.equipment = value.equipment
  if (value.loadUnit === 'kg' || value.loadUnit === 'lb') result.loadUnit = value.loadUnit
  const sets = boundedInt(value.defaultSets, DEFAULT_SETS_MAX)
  if (sets !== null) result.defaultSets = sets
  const reps = boundedInt(value.defaultReps, DEFAULT_REPS_MAX)
  if (reps !== null) result.defaultReps = reps
  if (value.favourite === true) result.favourite = true
  return Object.keys(result).length > 0 ? result : null
}

// The settings after a change: `null` clears a field, an absent field is kept.
export function patchExerciseSettings(
  current: ExerciseSettings | null | undefined,
  patch: ExerciseSettings,
): ExerciseSettings | null {
  const merged: Record<string, unknown> = { ...(current ?? {}) }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue
    merged[key] = value
  }
  return normalizeExerciseSettings(merged)
}

// ── Load unit ──

export const KG_PER_LB = 0.45359237

// The unit an exercise's loads are shown and typed in: its own, else the app's.
export function resolveLoadUnit(
  settings: ExerciseSettings | null | undefined,
  appUnit: ExerciseLoadUnit,
): ExerciseLoadUnit {
  return settings?.loadUnit === 'kg' || settings?.loadUnit === 'lb' ? settings.loadUnit : appUnit
}

// A load in kg, in the unit asked: lb to 0.1 (so 45 lb typed reads back 45).
export function loadInUnit(kg: number, unit: ExerciseLoadUnit): number {
  return unit === 'lb' ? Math.round((kg / KG_PER_LB) * 10) / 10 : Math.round(kg * 100) / 100
}

// What was typed in the unit, in kg to 0.01 (weights are kept in kg everywhere).
export function loadToKg(value: number, unit: ExerciseLoadUnit): number {
  return Math.round((unit === 'lb' ? value * KG_PER_LB : value) * 100) / 100
}

// ── Default sets ──

export interface DefaultSet {
  reps?: number
}

// The sets a new entry of this exercise starts with, when Mel set them. Only
// the types counted in reps: a hold or a run has nothing to preset. Reps alone
// make one set.
export function defaultSetsFor(
  settings: ExerciseSettings | null | undefined,
  trackingType: ExerciseTrackingType,
): DefaultSet[] {
  if (!settings) return []
  if (trackingType !== ExerciseTrackingType.WEIGHT_REPS && trackingType !== ExerciseTrackingType.BODYWEIGHT_REPS) {
    return []
  }
  const count = settings.defaultSets ?? (settings.defaultReps ? 1 : 0)
  return Array.from({ length: count }, () => (settings.defaultReps ? { reps: settings.defaultReps } : {}))
}

// ── Duplicate ──

export const EXERCISE_NAME_MAX = 100

// "Squat (copie)", then "Squat (copie 2)"…: the first name `taken` does not refuse.
// The result never exceeds EXERCISE_NAME_MAX: the base name is shortened to make room.
export function duplicateName(name: string, copy: string, taken: (candidate: string) => boolean): string {
  const build = (suffix: string): string => {
    const room = Math.max(1, EXERCISE_NAME_MAX - suffix.length)
    return `${name.length > room ? name.slice(0, room).trimEnd() : name}${suffix}`
  }
  const first = build(` (${copy})`)
  if (!taken(first)) return first
  for (let n = 2; n < 100; n++) {
    const candidate = build(` (${copy} ${n})`)
    if (!taken(candidate)) return candidate
  }
  return build(` (${copy} ${Date.now()})`)
}

// ── Records ──

export type ExerciseRecordKind = 'e1rm' | 'heaviest' | 'reps' | 'volume' | 'duration' | 'distance' | 'pace'

export interface ExerciseRecord {
  kind: ExerciseRecordKind
  // e1rm, heaviest, volume: kg · reps: count · duration: s · distance: m · pace: s per km.
  value: number
  date: string
  workoutId: string
}

export interface RecordSession {
  workoutId: string
  date: string
  sets: ReadonlyArray<{
    reps: number | null
    weightKg: number | null
    durationSec: number | null
    distanceM: number | null
    variant?: string | null
    completedAt: string | null
  }>
}

// Epley, capped at 12 reps (the same rule as the progression curve).
const EPLEY_MAX_REPS = 12
const e1rm = (reps: number, kg: number): number => (reps === 1 ? kg : kg * (1 + Math.min(reps, EPLEY_MAX_REPS) / 30))

const KINDS: Record<ExerciseTrackingType, ExerciseRecordKind[]> = {
  [ExerciseTrackingType.WEIGHT_REPS]: ['e1rm', 'heaviest', 'reps', 'volume'],
  [ExerciseTrackingType.BODYWEIGHT_REPS]: ['reps'],
  [ExerciseTrackingType.DURATION]: ['duration'],
  [ExerciseTrackingType.DISTANCE]: ['distance', 'pace'],
}

// The best of each kind this type has, with the day it was reached (the
// earliest day on a tie: a record is broken, not equalled). Completed sets
// only; a set with a variant (tempo…) is left out, it is harder for the same
// reps. Volume (load x reps) is for loaded exercises only: bodyweight has no
// load to sum. `sessions` must already leave out warm-up, skill and stretch sets.
export function exerciseRecords(
  trackingType: ExerciseTrackingType,
  sessions: readonly RecordSession[],
): ExerciseRecord[] {
  const best = new Map<ExerciseRecordKind, ExerciseRecord>()
  const offer = (kind: ExerciseRecordKind, value: number, session: RecordSession): void => {
    if (!Number.isFinite(value) || value <= 0) return
    const current = best.get(kind)
    const better = kind === 'pace' ? !current || value < current.value : !current || value > current.value
    const earlier = current !== undefined && value === current.value && session.date < current.date
    if (better || earlier) best.set(kind, { kind, value, date: session.date, workoutId: session.workoutId })
  }
  for (const session of sessions) {
    let volume = 0
    for (const set of session.sets) {
      if (set.completedAt === null || set.variant) continue
      const { reps, weightKg, durationSec, distanceM } = set
      if (reps !== null && reps >= 1) {
        offer('reps', reps, session)
        if (weightKg !== null && weightKg > 0) {
          offer('e1rm', e1rm(reps, weightKg), session)
          volume += reps * weightKg
        }
      }
      if (weightKg !== null && weightKg > 0 && trackingType === ExerciseTrackingType.WEIGHT_REPS) {
        offer('heaviest', weightKg, session)
      }
      if (durationSec !== null) offer('duration', durationSec, session)
      if (distanceM !== null) {
        offer('distance', distanceM, session)
        if (durationSec !== null && durationSec > 0 && distanceM > 0) {
          offer('pace', durationSec / (distanceM / 1000), session)
        }
      }
    }
    offer('volume', volume, session)
  }
  return KINDS[trackingType].flatMap((kind) => {
    const record = best.get(kind)
    return record ? [record] : []
  })
}
