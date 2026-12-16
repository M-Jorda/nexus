// Story 30.2 — a session split into parts (warm-up, skill, session, finisher,
// stretches): their order, how each one is done and what it counts for, and the
// blocks saved per section. Pure: used by the phone and the API.

import type { SavedBlock, SavedSupersetSet, SessionSection } from './entities'
import { countsInProgress } from './training-insights'

export const BUILT_IN_SECTIONS = ['warmup', 'skill', 'main', 'finisher', 'stretch'] as const
export type BuiltInSectionId = (typeof BUILT_IN_SECTIONS)[number]

export const SESSION_SECTIONS_MAX = 20
export const SAVED_BLOCKS_MAX = 50
export const SAVED_BLOCK_EXERCISES_MAX = 30
const BLOCK_NAME_MAX = 80
const BLOCK_SETS_MAX = 20

export function isBuiltInSection(id: string): id is BuiltInSectionId {
  return (BUILT_IN_SECTIONS as readonly string[]).includes(id)
}

type Sectioned = { section?: string | null }

// No section is the main one, "Séance": old sessions do not change.
export function sectionIdOf(entry: Sectioned): string {
  return entry.section ?? 'main'
}

// The other way: what an entry stores for a section.
export function storedSection(id: string): string | null {
  return id === 'main' ? null : id
}

// 'list': a check or a timer per exercise, without load or reps (warm-up,
// stretches). 'skill': practice time, best hold, attempts. The rest — a custom
// section included — is training as usual.
export type SectionMode = 'list' | 'skill' | 'standard'

export function sectionMode(section: string | null | undefined): SectionMode {
  if (section === 'warmup' || section === 'stretch') return 'list'
  return section === 'skill' ? 'skill' : 'standard'
}

// Left out of records, progression, volume and sets per muscle.
export function excludedFromProgress(section: string | null | undefined): boolean {
  return sectionMode(section) !== 'standard'
}

// For the progress of a routine: by section; an entry without one, by name.
export function entryCountsInProgress(section: string | null | undefined, exerciseName: string): boolean {
  return section ? !excludedFromProgress(section) : countsInProgress(exerciseName)
}

// ── The list of sections ──

// The sections in order: what is stored (renames, additions, order), with any
// built-in it lacks put back after the one before it. An empty name is the
// built-in's own, in the app's language.
export function sectionList(stored?: readonly SessionSection[] | null): SessionSection[] {
  const seen = new Set<string>()
  const list: SessionSection[] = []
  for (const section of stored ?? []) {
    if (seen.has(section.id)) continue
    seen.add(section.id)
    list.push({ id: section.id, name: section.name })
  }
  BUILT_IN_SECTIONS.forEach((id, index) => {
    if (seen.has(id)) return
    const before = BUILT_IN_SECTIONS.slice(0, index)
    const at = Math.max(-1, ...before.map((other) => list.findIndex((section) => section.id === other)))
    list.splice(at + 1, 0, { id, name: '' })
  })
  return list
}

export function renameSection(
  stored: readonly SessionSection[] | null | undefined,
  id: string,
  name: string,
): SessionSection[] {
  const trimmed = name.trim().slice(0, 40)
  // A custom section keeps its name rather than none.
  if (!trimmed && !isBuiltInSection(id)) return sectionList(stored)
  return sectionList(stored).map((section) => (section.id === id ? { id, name: trimmed } : section))
}

// A new section goes before the stretches.
export function addSection(
  stored: readonly SessionSection[] | null | undefined,
  id: string,
  name: string,
): SessionSection[] {
  const list = sectionList(stored)
  const trimmed = name.trim().slice(0, 40)
  if (!trimmed || list.length >= SESSION_SECTIONS_MAX) return list
  const stretch = list.findIndex((section) => section.id === 'stretch')
  list.splice(stretch, 0, { id, name: trimmed })
  return list
}

// Grouped by section, then by position. A section the list doesn't know (added
// on another phone, not here yet) sits before the stretches.
export function orderBySection<E extends Sectioned & { position: number }>(
  entries: readonly E[],
  sections: readonly SessionSection[] = sectionList(),
): E[] {
  const ranks = new Map(sections.map((section, index) => [section.id, index]))
  const unknown = (ranks.get('stretch') ?? sections.length) - 0.5
  const rank = (entry: E) => ranks.get(sectionIdOf(entry)) ?? unknown
  return [...entries].sort(
    (a, b) => rank(a) - rank(b) || sectionIdOf(a).localeCompare(sectionIdOf(b)) || a.position - b.position,
  )
}

// ── List mode ──

// The sets a timer can run, in the order they are done.
export function timedSetsLeft<
  S extends { id: string; completedAt: unknown; durationSec: number | null },
  E extends { id: string; sets: S[] },
>(entries: readonly E[]): Array<{ entry: E; set: S; index: number; seconds: number }> {
  return entries.flatMap((entry) =>
    entry.sets.flatMap((set, index) =>
      set.completedAt === null && set.durationSec !== null && set.durationSec > 0
        ? [{ entry, set, index, seconds: set.durationSec }]
        : [],
    ),
  )
}

// ── Saved blocks ──

interface BlockEntry {
  supersetId?: string | null
  restSeconds?: number | null
  exercise: { id: string }
  sets: ReadonlyArray<Omit<SavedSupersetSet, 'variant'> & { variant?: string | null }>
}

// A section's exercises as a block: in order, each one tied or not to the one
// above (a superset), its sets as targets — empty ones kept (a warm-up item is
// often only a check).
export function toSavedBlock(
  entries: readonly BlockEntry[],
  section: string,
  name: string,
  id: string,
): SavedBlock {
  return {
    id,
    name: name.trim().slice(0, BLOCK_NAME_MAX),
    section,
    exercises: entries.slice(0, SAVED_BLOCK_EXERCISES_MAX).map((entry, index) => ({
      exerciseId: entry.exercise.id,
      restSeconds: entry.restSeconds ?? null,
      linked: index > 0 && !!entry.supersetId && entries[index - 1]!.supersetId === entry.supersetId,
      sets: entry.sets.slice(0, BLOCK_SETS_MAX).map((set) => ({
        reps: set.reps,
        weightKg: set.weightKg,
        durationSec: set.durationSec,
        distanceM: set.distanceM,
        elevationM: set.elevationM,
        variant: set.variant ?? null,
      })),
    })),
  }
}

// Saving under a name this section already has replaces that block.
export function withSavedBlock(list: readonly SavedBlock[], saved: SavedBlock): SavedBlock[] {
  const key = saved.name.toLocaleLowerCase()
  const others = list.filter(
    (block) => block.id !== saved.id && !(block.section === saved.section && block.name.toLocaleLowerCase() === key),
  )
  return [...others, saved].slice(-SAVED_BLOCKS_MAX)
}

// ── A skill's best hold ──

// One point per session holding one: its longest, oldest first.
export function bestHoldPoints<S extends { holdSec?: number | null }>(
  sessions: ReadonlyArray<{ workoutId: string; date: string; createdAt: string; sets: readonly S[] }>,
): Array<{ workoutId: string; date: string; value: number; bestSet: S }> {
  return [...sessions]
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .flatMap((session) => {
      const best = session.sets.reduce<S | null>(
        (top, set) => ((set.holdSec ?? 0) > (top?.holdSec ?? 0) ? set : top),
        null,
      )
      return best ? [{ workoutId: session.workoutId, date: session.date, value: best.holdSec!, bestSet: best }] : []
    })
}
