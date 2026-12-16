import { describe, expect, it } from 'vitest'
import {
  defaultSetsFor,
  duplicateName,
  exerciseRecords,
  ExerciseTrackingType as Type,
  loadInUnit,
  loadToKg,
  normalizeExerciseSettings,
  patchExerciseSettings,
  resolveLoadUnit,
  type RecordSession,
} from '@nexus/types'

const set = (over: Partial<RecordSession['sets'][number]>): RecordSession['sets'][number] => ({
  reps: null,
  weightKg: null,
  durationSec: null,
  distanceM: null,
  completedAt: '2026-12-01T10:00:00.000Z',
  ...over,
})

describe('normalizeExerciseSettings', () => {
  it('keeps valid fields and drops the rest', () => {
    expect(
      normalizeExerciseSettings({ equipment: 'barbell', loadUnit: 'lb', defaultSets: 4, defaultReps: 8, favourite: true, x: 1 }),
    ).toEqual({ equipment: 'barbell', loadUnit: 'lb', defaultSets: 4, defaultReps: 8, favourite: true })
    expect(normalizeExerciseSettings({ equipment: 'spaceship', loadUnit: 'st', defaultSets: 0, defaultReps: 101 })).toBeNull()
    expect(normalizeExerciseSettings({ defaultSets: 2.5, favourite: false })).toBeNull()
    expect(normalizeExerciseSettings(null)).toBeNull()
    expect(normalizeExerciseSettings('x')).toBeNull()
  })
})

describe('patchExerciseSettings', () => {
  it('changes some fields, clears with null, keeps the others', () => {
    const start = { equipment: 'cable', defaultSets: 3, favourite: true } as const
    expect(patchExerciseSettings(start, { defaultSets: 5 })).toEqual({ equipment: 'cable', defaultSets: 5, favourite: true })
    expect(patchExerciseSettings(start, { equipment: null })).toEqual({ defaultSets: 3, favourite: true })
    expect(patchExerciseSettings(start, { favourite: false, defaultSets: null, equipment: null })).toBeNull()
    expect(patchExerciseSettings(null, { loadUnit: 'kg' })).toEqual({ loadUnit: 'kg' })
  })
})

describe('load unit', () => {
  it('converts both ways and reads back as typed', () => {
    expect(loadInUnit(20.41, 'lb')).toBe(45)
    expect(loadToKg(45, 'lb')).toBe(20.41)
    expect(loadInUnit(82.5, 'kg')).toBe(82.5)
    expect(loadToKg(82.5, 'kg')).toBe(82.5)
  })
})

describe('defaultSetsFor', () => {
  it('presets rep-counted exercises only', () => {
    expect(defaultSetsFor({ defaultSets: 3, defaultReps: 8 }, Type.WEIGHT_REPS)).toEqual([{ reps: 8 }, { reps: 8 }, { reps: 8 }])
    expect(defaultSetsFor({ defaultSets: 2 }, Type.BODYWEIGHT_REPS)).toEqual([{}, {}])
    expect(defaultSetsFor({ defaultReps: 10 }, Type.BODYWEIGHT_REPS)).toEqual([{ reps: 10 }])
    expect(defaultSetsFor({ defaultSets: 3, defaultReps: 8 }, Type.DURATION)).toEqual([])
    expect(defaultSetsFor({ favourite: true }, Type.WEIGHT_REPS)).toEqual([])
    expect(defaultSetsFor(null, Type.WEIGHT_REPS)).toEqual([])
  })
})

describe('duplicateName', () => {
  it('finds the first free name', () => {
    const taken = new Set(['Squat (copie)', 'Squat (copie 2)'])
    expect(duplicateName('Squat', 'copie', (n) => taken.has(n))).toBe('Squat (copie 3)')
    expect(duplicateName('Row', 'copie', (n) => taken.has(n))).toBe('Row (copie)')
  })

  it('never exceeds 100 characters, even for a long name or a numbered copy', () => {
    const long = 'x'.repeat(100)
    const first = duplicateName(long, 'copie', () => false)
    expect(first.length).toBeLessThanOrEqual(100)
    expect(first.endsWith(' (copie)')).toBe(true)
    const numbered = duplicateName(long, 'copie', (n) => n === first)
    expect(numbered.length).toBeLessThanOrEqual(100)
    expect(numbered.endsWith(' (copie 2)')).toBe(true)
    expect(duplicateName(long, 'copie', () => true).length).toBeLessThanOrEqual(100)
  })
})

describe('exerciseRecords', () => {
  const sessions: RecordSession[] = [
    { workoutId: 'a', date: '2026-11-01', sets: [set({ reps: 5, weightKg: 100 }), set({ reps: 5, weightKg: 100 })] },
    { workoutId: 'b', date: '2026-11-15', sets: [set({ reps: 1, weightKg: 120 }), set({ reps: 8, weightKg: 60, completedAt: null })] },
    { workoutId: 'c', date: '2026-12-01', sets: [set({ reps: 12, weightKg: 50 }), set({ reps: 20, weightKg: 50, variant: 'Tempo 3-2-1' })] },
  ]
  const by = (kind: string) => exerciseRecords(Type.WEIGHT_REPS, sessions).find((r) => r.kind === kind)

  it('finds each weight record and its day', () => {
    expect(by('heaviest')).toMatchObject({ value: 120, date: '2026-11-15', workoutId: 'b' })
    expect(by('e1rm')).toMatchObject({ value: 120, workoutId: 'b' })
    expect(by('reps')).toMatchObject({ value: 12, workoutId: 'c' })
    expect(by('volume')).toMatchObject({ value: 1000, workoutId: 'a' })
  })

  it('ignores sets not completed and sets with a variant', () => {
    expect(by('reps')?.value).toBe(12)
    expect(by('volume')?.workoutId).toBe('a')
  })

  it('has no volume record for bodyweight reps', () => {
    const kinds = exerciseRecords(Type.BODYWEIGHT_REPS, [
      { workoutId: 'a', date: '2026-11-01', sets: [set({ reps: 10, weightKg: 20 })] },
    ]).map((r) => r.kind)
    expect(kinds).toEqual(['reps'])
  })

  it('keeps the earliest day on a tie', () => {
    const tie: RecordSession[] = [
      { workoutId: 'late', date: '2026-12-01', sets: [set({ reps: 10, weightKg: 40 })] },
      { workoutId: 'early', date: '2026-11-01', sets: [set({ reps: 10, weightKg: 40 })] },
    ]
    expect(exerciseRecords(Type.WEIGHT_REPS, tie).find((r) => r.kind === 'heaviest')?.workoutId).toBe('early')
  })

  it('reads the records of the other types', () => {
    expect(exerciseRecords(Type.BODYWEIGHT_REPS, [{ workoutId: 'a', date: '2026-11-01', sets: [set({ reps: 15 })] }]).map((r) => r.kind)).toEqual(['reps'])
    expect(exerciseRecords(Type.DURATION, [{ workoutId: 'a', date: '2026-11-01', sets: [set({ durationSec: 90 }), set({ durationSec: 120 })] }])).toEqual([
      { kind: 'duration', value: 120, date: '2026-11-01', workoutId: 'a' },
    ])
    const run = exerciseRecords(Type.DISTANCE, [
      { workoutId: 'a', date: '2026-11-01', sets: [set({ distanceM: 5000, durationSec: 1500 })] },
      { workoutId: 'b', date: '2026-11-08', sets: [set({ distanceM: 3000, durationSec: 840 })] },
    ])
    expect(run.find((r) => r.kind === 'distance')).toMatchObject({ value: 5000, workoutId: 'a' })
    expect(run.find((r) => r.kind === 'pace')).toMatchObject({ value: 280, workoutId: 'b' })
  })

  it('has no record without a completed set', () => {
    expect(exerciseRecords(Type.WEIGHT_REPS, [])).toEqual([])
    expect(exerciseRecords(Type.WEIGHT_REPS, [{ workoutId: 'a', date: '2026-11-01', sets: [set({ reps: 5, weightKg: 50, completedAt: null })] }])).toEqual([])
  })
})

describe('resolveLoadUnit', () => {
  it('uses the exercise unit, else the app unit', () => {
    expect(resolveLoadUnit({ loadUnit: 'lb' }, 'kg')).toBe('lb')
    expect(resolveLoadUnit({ loadUnit: 'kg' }, 'lb')).toBe('kg')
    expect(resolveLoadUnit({ favourite: true }, 'lb')).toBe('lb')
    expect(resolveLoadUnit(null, 'kg')).toBe('kg')
  })
  it('round-trips a load typed in lb', () => {
    expect(loadInUnit(loadToKg(45, 'lb'), 'lb')).toBe(45)
  })
})
