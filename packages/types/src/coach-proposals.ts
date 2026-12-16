// Story 30.3 — what Mel wants to achieve, when the coach asks where Mel stands,
// and the coach's proposed warm-up, skill work and stretches: its answer checked
// and its exercise names matched to the existing ones. Pure: no I/O.

import { z } from 'zod'
import type { TrainingObjective } from './entities'
import { ExerciseTrackingType } from './enums'

export const OBJECTIVES_MAX = 12
export const OBJECTIVE_NAME_MAX = 60
export const OBJECTIVE_TEXT_MAX = 200
export const CHECK_IN_AFTER_DAYS = 21

// ── Where does Mel stand ──

const dayNumber = (date: string): number => Date.parse(`${date.slice(0, 10)}T00:00:00Z`) / 86_400_000

// `today`: the phone's day, YYYY-MM-DD. An unreadable date asks again.
export function checkInDue(objective: Pick<TrainingObjective, 'checkedAt'>, today: string): boolean {
  const days = dayNumber(today) - dayNumber(objective.checkedAt)
  return Number.isNaN(days) || days >= CHECK_IN_AFTER_DAYS
}

const freeText = (text: string | null): string | null => text?.trim().slice(0, OBJECTIVE_TEXT_MAX) || null

// Mel's answer: where Mel stands, confirmed today.
export function withCheckIn(
  objectives: readonly TrainingObjective[],
  id: string,
  text: string,
  date: string,
): TrainingObjective[] {
  return objectives.map((objective) =>
    objective.id === id ? { ...objective, today: freeText(text), checkedAt: date } : objective,
  )
}

// The profile screen's list as saved: a line without a name is dropped, and a
// changed « today » counts as confirmed on `date`.
export function savedObjectives(
  edited: readonly TrainingObjective[],
  before: readonly TrainingObjective[],
  date: string,
): TrainingObjective[] {
  const old = new Map(before.map((objective) => [objective.id, objective]))
  return edited
    .map((objective) => {
      const today = freeText(objective.today)
      const previous = old.get(objective.id)
      return {
        id: objective.id,
        name: objective.name.trim().slice(0, OBJECTIVE_NAME_MAX),
        kind: objective.kind,
        today,
        target: freeText(objective.target),
        checkedAt: previous && previous.today === today ? previous.checkedAt : date,
      }
    })
    .filter((objective) => objective.name !== '')
    .slice(0, OBJECTIVES_MAX)
}

// ── Exercise names ──

interface KnownExercise {
  id: string
  name: string
  trackingType: ExerciseTrackingType
  archived?: boolean
}

// Case, accents, punctuation and plurals aside: « Étirement des ischios » is
// « etirements des ischio ».
const looseKey = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => (word.length > 3 ? word.replace(/s$/, '') : word))
    .join(' ')

// The exercise a proposed name stands for, or null (a new one). The same name
// first, then the loose one; an exercise in use before an archived one. A name
// that only contains another is another exercise (« Pompes » / « Pompes
// piquées »).
export function matchExerciseName<E extends { name: string; archived?: boolean }>(
  name: string,
  exercises: readonly E[],
): E | null {
  const exact = name.normalize('NFC').trim().toLocaleLowerCase('fr')
  const loose = looseKey(name)
  if (!loose) return null
  const inUseFirst = [...exercises].sort((a, b) => Number(!!a.archived) - Number(!!b.archived))
  return (
    inUseFirst.find((exercise) => exercise.name.normalize('NFC').toLocaleLowerCase('fr') === exact) ??
    inUseFirst.find((exercise) => looseKey(exercise.name) === loose) ??
    null
  )
}

// ── The coach's answer ──

export const PROPOSAL_SECTIONS = ['warmup', 'skill', 'stretch'] as const
export type ProposalSection = (typeof PROPOSAL_SECTIONS)[number]

const PROPOSALS_PER_SECTION = 8
// A skill's practice time, the one value its sets need.
const SKILL_PRACTICE_SEC = 300

export interface ProposedExercise {
  // One of Mel's exercises, or null for a new one.
  exerciseId: string | null
  name: string
  trackingType: ExerciseTrackingType
  sets: number
  reps: number | null
  durationSec: number | null
  why: string
}

export type SessionProposals = Record<ProposalSection, ProposedExercise[]>

// Out of bounds, 0 or missing: none.
const bounded = (min: number, max: number) => z.number().int().min(min).max(max).nullable().catch(null)

const itemSchema = z.object({
  name: z
    .string()
    .transform((name) => name.replace(/\s+/g, ' ').trim().slice(0, 100))
    .pipe(z.string().min(1)),
  trackingType: z.nativeEnum(ExerciseTrackingType).nullable().catch(null),
  sets: bounded(1, 10),
  reps: bounded(1, 100),
  durationSec: bounded(5, 3_600),
  why: z
    .string()
    .transform((why) => why.trim().slice(0, 300))
    .catch(''),
})

const group = z.array(z.unknown()).catch([])
const answerSchema = z.object({ warmup: group, skill: group, stretch: group })

// The AI's answer, checked item by item (a bad one is dropped alone). An
// exercise already in that section of the session (`present`) or proposed twice
// is left out. Null when nothing usable came.
export function parseSessionProposals(
  raw: unknown,
  exercises: readonly KnownExercise[],
  present: ReadonlyArray<{ exerciseId: string; section: string | null }> = [],
): SessionProposals | null {
  const answer = answerSchema.safeParse(raw)
  if (!answer.success) return null
  const result: SessionProposals = { warmup: [], skill: [], stretch: [] }
  for (const section of PROPOSAL_SECTIONS) {
    const seen = new Set(
      present
        .filter((entry) => entry.section === section)
        .map((entry) => exercises.find((exercise) => exercise.id === entry.exerciseId)?.name)
        .filter((name): name is string => name !== undefined)
        .map(looseKey),
    )
    for (const rawItem of answer.data[section]) {
      if (result[section].length >= PROPOSALS_PER_SECTION) break
      const parsed = itemSchema.safeParse(rawItem)
      if (!parsed.success) continue
      const item = parsed.data
      const existing = matchExerciseName(item.name, exercises)
      const name = existing?.name ?? item.name
      const key = looseKey(name)
      if (!key || seen.has(key)) continue
      seen.add(key)
      const skill = section === 'skill'
      result[section].push({
        exerciseId: existing?.id ?? null,
        name,
        trackingType:
          existing?.trackingType ??
          item.trackingType ??
          (item.durationSec ? ExerciseTrackingType.DURATION : ExerciseTrackingType.BODYWEIGHT_REPS),
        sets: item.sets ?? 1,
        reps: skill || item.durationSec !== null ? null : item.reps,
        durationSec: item.durationSec ?? (skill ? SKILL_PRACTICE_SEC : null),
        why: item.why,
      })
    }
  }
  return PROPOSAL_SECTIONS.some((section) => result[section].length > 0) ? result : null
}
