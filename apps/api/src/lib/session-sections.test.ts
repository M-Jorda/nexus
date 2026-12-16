import { describe, expect, it } from 'vitest'
import {
  addSection,
  bestHoldPoints,
  entryCountsInProgress,
  excludedFromProgress,
  orderBySection,
  renameSection,
  SAVED_BLOCKS_MAX,
  sectionList,
  sectionMode,
  storedSection,
  timedSetsLeft,
  toSavedBlock,
  withSavedBlock,
  type SavedBlock,
} from '@nexus/types'

const ids = (list: Array<{ id: string }>) => list.map((item) => item.id)
const BUILT_IN = ['warmup', 'skill', 'main', 'finisher', 'stretch']

describe('sectionList', () => {
  it('gives the built-ins in their order when nothing is stored', () => {
    expect(ids(sectionList())).toEqual(BUILT_IN)
    expect(sectionList().every((section) => section.name === '')).toBe(true)
  })

  it('keeps the stored order and puts a missing built-in back in place', () => {
    const stored = [
      { id: 'main', name: 'Force' },
      { id: 'grip', name: 'Poigne' },
      { id: 'main', name: 'twice' },
      { id: 'stretch', name: '' },
    ]
    expect(ids(sectionList(stored))).toEqual(['warmup', 'skill', 'main', 'finisher', 'grip', 'stretch'])
    expect(sectionList(stored).find((section) => section.id === 'main')?.name).toBe('Force')
  })

  it('adds a section before the stretches, and renames one', () => {
    const added = addSection(undefined, 'grip', ' Poigne ')
    expect(ids(added)).toEqual(['warmup', 'skill', 'main', 'finisher', 'grip', 'stretch'])
    expect(addSection(added, 'other', '  ')).toEqual(added)
    expect(renameSection(added, 'warmup', 'Mise en route')[0]).toEqual({ id: 'warmup', name: 'Mise en route' })
    // A built-in goes back to its own name; a custom one keeps its.
    expect(renameSection(added, 'warmup', '')[0]).toEqual({ id: 'warmup', name: '' })
    expect(renameSection(added, 'grip', '')).toEqual(added)
  })
})

describe('orderBySection', () => {
  const entry = (id: string, position: number, section: string | null = null) => ({ id, position, section })

  it('groups by section, then by position; no section is the main one', () => {
    const entries = [entry('a', 0), entry('s', 1, 'stretch'), entry('w', 2, 'warmup'), entry('b', 3)]
    expect(ids(orderBySection(entries))).toEqual(['w', 'a', 'b', 's'])
  })

  it('follows a custom section, and keeps an unknown one before the stretches', () => {
    const entries = [entry('s', 0, 'stretch'), entry('g', 1, 'grip'), entry('f', 2, 'finisher'), entry('m', 3)]
    expect(ids(orderBySection(entries, addSection(undefined, 'grip', 'Poigne')))).toEqual(['m', 'f', 'g', 's'])
    expect(ids(orderBySection(entries))).toEqual(['m', 'f', 'g', 's'])
  })
})

describe('what a section is and counts for', () => {
  it('has its mode', () => {
    expect([sectionMode('warmup'), sectionMode('stretch'), sectionMode('skill')]).toEqual(['list', 'list', 'skill'])
    expect([sectionMode(null), sectionMode('finisher'), sectionMode('grip')]).toEqual([
      'standard',
      'standard',
      'standard',
    ])
    expect(storedSection('main')).toBeNull()
    expect(storedSection('skill')).toBe('skill')
  })

  it('leaves warm-ups, skill work and stretches out; by name only without a section', () => {
    expect(['warmup', 'skill', 'stretch'].every((section) => excludedFromProgress(section))).toBe(true)
    expect(excludedFromProgress(null)).toBe(false)
    expect(entryCountsInProgress('warmup', 'Pompes')).toBe(false)
    expect(entryCountsInProgress(null, 'Échauffement')).toBe(false)
    expect(entryCountsInProgress(null, 'Pompes')).toBe(true)
    expect(entryCountsInProgress('finisher', 'Handstand push-ups')).toBe(true)
  })
})

describe('timedSetsLeft', () => {
  it('lists the unchecked sets with a duration, in order', () => {
    const set = (id: string, durationSec: number | null, done = false) => ({
      id,
      durationSec,
      completedAt: done ? '2026-12-08T10:00:00.000Z' : null,
    })
    const refs = timedSetsLeft([
      { id: 'a', sets: [set('a1', 30, true), set('a2', 30)] },
      { id: 'b', sets: [set('b1', null)] },
      { id: 'c', sets: [set('c1', 45)] },
    ])
    expect(refs.map((ref) => [ref.set.id, ref.index, ref.seconds])).toEqual([
      ['a2', 1, 30],
      ['c1', 0, 45],
    ])
  })
})

describe('saved blocks', () => {
  const empty = { reps: null, weightKg: null, durationSec: null, distanceM: null, elevationM: null }
  const entry = (id: string, supersetId: string | null = null) => ({
    exercise: { id },
    supersetId,
    restSeconds: supersetId ? 30 : null,
    sets: [{ ...empty }],
  })

  it('keeps the order, the supersets and the sets, empty ones too', () => {
    const block = toSavedBlock([entry('a'), entry('b', 's'), entry('c', 's')], 'warmup', ' Haut ', 'id1')
    expect(block).toMatchObject({ id: 'id1', name: 'Haut', section: 'warmup' })
    expect(block.exercises.map((item) => [item.exerciseId, item.linked])).toEqual([
      ['a', false],
      ['b', false],
      ['c', true],
    ])
    expect(block.exercises[0]!.sets).toEqual([{ ...empty, variant: null }])
  })

  it('replaces the same name of the same section only, and keeps 50', () => {
    const block = (id: string, name: string, section = 'warmup'): SavedBlock => ({
      id,
      name,
      section,
      exercises: [],
    })
    const list = [block('1', 'Haut'), block('2', 'Haut', 'stretch')]
    expect(ids(withSavedBlock(list, block('3', 'haut')))).toEqual(['2', '3'])
    const full = Array.from({ length: SAVED_BLOCKS_MAX }, (_, index) => block(`${index}`, `b${index}`))
    const next = withSavedBlock(full, block('new', 'new'))
    expect(next).toHaveLength(SAVED_BLOCKS_MAX)
    expect(next.at(-1)!.id).toBe('new')
  })
})

describe('bestHoldPoints', () => {
  it('takes each session longest hold, oldest first, and skips sessions without one', () => {
    const session = (workoutId: string, date: string, holds: Array<number | null>) => ({
      workoutId,
      date,
      createdAt: `${date}T10:00:00.000Z`,
      sets: holds.map((holdSec) => ({ holdSec })),
    })
    const points = bestHoldPoints([
      session('c', '2026-12-05', [null]),
      session('b', '2026-12-03', [8, 14, 11]),
      session('a', '2026-12-01', [9]),
    ])
    expect(points.map((point) => [point.workoutId, point.value])).toEqual([
      ['a', 9],
      ['b', 14],
    ])
  })
})
