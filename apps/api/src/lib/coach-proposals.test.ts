import { describe, expect, it } from 'vitest'
import {
  checkInDue,
  ExerciseTrackingType,
  matchExerciseName,
  parseSessionProposals,
  savedObjectives,
  withCheckIn,
  type TrainingObjective,
} from '@nexus/types'

const objective = (over: Partial<TrainingObjective> = {}): TrainingObjective => ({
  id: 'o1',
  name: 'Handstand',
  kind: 'skill',
  today: 'contre le mur',
  target: '10 s libre',
  checkedAt: '2026-11-01',
  ...over,
})

const exercise = (id: string, name: string, over: { archived?: boolean; trackingType?: ExerciseTrackingType } = {}) => ({
  id,
  name,
  trackingType: over.trackingType ?? ExerciseTrackingType.BODYWEIGHT_REPS,
  archived: over.archived ?? false,
})

describe('checkInDue', () => {
  it('asks from 21 days on', () => {
    expect(checkInDue(objective({ checkedAt: '2026-11-01' }), '2026-11-21')).toBe(false)
    expect(checkInDue(objective({ checkedAt: '2026-11-01' }), '2026-11-22')).toBe(true)
    expect(checkInDue(objective({ checkedAt: '2026-12-20' }), '2027-01-10')).toBe(true)
  })

  it('asks again when the date is unreadable', () => {
    expect(checkInDue(objective({ checkedAt: '' }), '2026-11-22')).toBe(true)
  })
})

describe('withCheckIn', () => {
  it('updates today and the date of that objective only', () => {
    const list = [objective(), objective({ id: 'o2', name: 'Grand écart', kind: 'mobility' })]
    const next = withCheckIn(list, 'o1', '  3 s libre ', '2026-12-08')
    expect(next[0]).toEqual({ ...list[0], today: '3 s libre', checkedAt: '2026-12-08' })
    expect(next[1]).toBe(list[1])
    expect(withCheckIn(list, 'o1', '  ', '2026-12-08')[0]!.today).toBeNull()
  })
})

describe('savedObjectives', () => {
  it('drops nameless lines and dates a new or changed « today »', () => {
    const before = [objective(), objective({ id: 'o2', name: 'Grand écart', today: null })]
    const next = savedObjectives(
      [
        objective({ name: '  Handstand libre ' }),
        objective({ id: 'o2', name: 'Grand écart', today: 'à 30 cm', target: ' ' }),
        objective({ id: 'o3', name: '   ' }),
        objective({ id: 'o4', name: 'L-sit', checkedAt: '2020-01-01' }),
      ],
      before,
      '2026-12-08',
    )
    expect(next.map((item) => [item.id, item.name, item.checkedAt])).toEqual([
      ['o1', 'Handstand libre', '2026-11-01'],
      ['o2', 'Grand écart', '2026-12-08'],
      ['o4', 'L-sit', '2026-12-08'],
    ])
    expect(next[1]!.target).toBeNull()
  })
})

describe('matchExerciseName', () => {
  const list = [
    exercise('a', 'Étirement des ischios'),
    exercise('b', 'Pompes'),
    exercise('c', 'Pompes piquées'),
    exercise('d', 'Chat-vache', { archived: true }),
    exercise('e', 'Chat vache'),
  ]

  it('ignores case, accents, punctuation and plurals', () => {
    expect(matchExerciseName('etirements des ischio', list)?.id).toBe('a')
    expect(matchExerciseName('POMPE PIQUÉE', list)?.id).toBe('c')
  })

  it('prefers the same name, then an exercise in use over an archived one', () => {
    expect(matchExerciseName('chat-vache', list)?.id).toBe('d')
    expect(matchExerciseName('Chat / vache', list)?.id).toBe('e')
  })

  it('does not match a name that only contains another', () => {
    expect(matchExerciseName('Pompes diamant', list)).toBeNull()
    expect(matchExerciseName(' - ', list)).toBeNull()
  })
})

describe('parseSessionProposals', () => {
  const known = [
    exercise('x1', 'Rotations d’épaules', { trackingType: ExerciseTrackingType.DURATION }),
    exercise('x2', 'Pompes'),
  ]

  it('matches existing exercises and keeps what each section needs', () => {
    const result = parseSessionProposals(
      {
        warmup: [
          { name: "rotations d'épaules", trackingType: 'BODYWEIGHT_REPS', sets: 1, reps: 0, durationSec: 45, why: 'x' },
          { name: 'Pompes', sets: 2, reps: 8, durationSec: 0 },
        ],
        skill: [{ name: 'Handstand contre le mur', sets: 3, reps: 5, durationSec: 0, why: ' progression ' }],
        stretch: [{ name: 'Étirement des poignets', trackingType: 'DURATION', sets: 99, durationSec: 30 }],
      },
      known,
    )
    expect(result?.warmup).toEqual([
      {
        exerciseId: 'x1',
        name: 'Rotations d’épaules',
        trackingType: ExerciseTrackingType.DURATION,
        sets: 1,
        reps: null,
        durationSec: 45,
        why: 'x',
      },
      {
        exerciseId: 'x2',
        name: 'Pompes',
        trackingType: ExerciseTrackingType.BODYWEIGHT_REPS,
        sets: 2,
        reps: 8,
        durationSec: null,
        why: '',
      },
    ])
    expect(result?.skill[0]).toMatchObject({
      exerciseId: null,
      sets: 3,
      reps: null,
      durationSec: 300,
      why: 'progression',
    })
    expect(result?.stretch[0]).toMatchObject({ exerciseId: null, sets: 1, durationSec: 30 })
  })

  it('drops bad items alone, doubles, and what the section already holds', () => {
    const result = parseSessionProposals(
      {
        warmup: [{ name: '  ' }, 'Pompes', { sets: 2 }, { name: 'Pompes' }, { name: 'Jumping jacks' }],
        skill: [{ name: 'L-sit' }, { name: 'l sit' }],
        stretch: 'none',
      },
      known,
      [{ exerciseId: 'x2', section: 'warmup' }],
    )
    expect(result?.warmup.map((item) => item.name)).toEqual(['Jumping jacks'])
    expect(result?.skill.map((item) => item.name)).toEqual(['L-sit'])
    expect(result?.stretch).toEqual([])
  })

  it('keeps an exercise of the main session proposed as a warm-up', () => {
    const result = parseSessionProposals({ warmup: [{ name: 'Pompes' }] }, known, [
      { exerciseId: 'x2', section: null },
    ])
    expect(result?.warmup[0]?.exerciseId).toBe('x2')
  })

  it('gives nothing for an unusable answer', () => {
    expect(parseSessionProposals(null, known)).toBeNull()
    expect(parseSessionProposals('texte', known)).toBeNull()
    expect(parseSessionProposals({ warmup: [], skill: [], stretch: [] }, known)).toBeNull()
  })
})
