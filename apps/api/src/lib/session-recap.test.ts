import { describe, expect, it } from 'vitest'
import {
  barShares,
  blockChange,
  comparisonKey,
  exerciseChanges,
  ExerciseTrackingType,
  movementChangedOn,
  previousSessionOf,
  sessionTotals,
  sessionVerdict,
  setsAlike,
  STEP_CAP_PERCENT,
  trendOf,
  workedMuscles,
  type BestSet,
  type Exercise,
  type WorkoutExercise,
  type WorkoutSet,
} from '@nexus/types'
import { buildProgress } from './progression'

// The app's best set (apps/mobile progression.ts), by the API's twin of it —
// the variant filtered first, as the phone's does.
const best: BestSet = (trackingType, sets, variant) => {
  const [point] = buildProgress(trackingType, [
    {
      workoutId: 'w',
      date: '',
      createdAt: '',
      sets: sets.filter((set) => (set.variant ?? null) === variant),
    },
  ])
  return point ? { value: point.value, set: point.bestSet } : null
}

let ids = 0
const set = (values: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: `s${++ids}`,
  position: 0,
  reps: null,
  weightKg: null,
  durationSec: null,
  distanceM: null,
  elevationM: null,
  rpe: null,
  completedAt: '2026-12-01T10:00:00Z',
  ...values,
})

const exercise = (id: string, values: Partial<Exercise> = {}): Exercise =>
  ({ id, name: id, trackingType: ExerciseTrackingType.WEIGHT_REPS, ...values }) as Exercise

const entry = (
  of: Exercise,
  sets: WorkoutSet[],
  section: string | null = null,
): WorkoutExercise => ({
  id: `e${++ids}`,
  position: 0,
  note: null,
  section,
  exercise: of,
  sets,
})

const session = (exercises: WorkoutExercise[], date = '2026-12-08') => ({ date, exercises })
const before = (exercises: WorkoutExercise[]) => session(exercises, '2026-12-01')

const bench = exercise('bench')
const pullUp = exercise('pull-up', { trackingType: ExerciseTrackingType.BODYWEIGHT_REPS })

const changeOf = (
  of: Exercise,
  now: WorkoutSet[],
  then: WorkoutSet[],
  section: string | null = null,
) =>
  exerciseChanges(session([entry(of, now, section)]), before([entry(of, then, section)]), best).get(
    comparisonKey({ exercise: of, section }),
  )

describe('previousSessionOf', () => {
  const log = (id: string, date: string, values: Record<string, unknown> = {}) => ({
    id,
    name: 'Haut',
    date,
    createdAt: `${date}T10:00:00Z`,
    startedAt: `${date}T10:00:00Z`,
    endedAt: `${date}T11:00:00Z` as string | null,
    exercises: [{ sets: [{ completedAt: `${date}T10:30:00Z` as string | null }] }],
    ...values,
  })
  const current = log('now', '2026-12-08')

  it('takes the latest finished session of the same name before this one', () => {
    const sessions = [
      log('old', '2026-11-20'),
      log('last', '2026-12-01'),
      current,
      log('after', '2026-12-09'),
    ]
    expect(previousSessionOf(sessions, current)?.id).toBe('last')
  })

  it('orders two sessions of one day by creation', () => {
    const morning = log('morning', '2026-12-08', { createdAt: '2026-12-08T07:00:00Z' })
    const evening = log('evening', '2026-12-08', { createdAt: '2026-12-08T19:00:00Z' })
    expect(previousSessionOf([morning, evening], current)?.id).toBe('morning')
  })

  it('passes over another name, a running session and one with nothing done', () => {
    const sessions = [
      log('other', '2026-12-05', { name: 'Bas' }),
      log('running', '2026-12-04', { endedAt: null }),
      log('empty', '2026-12-03', { exercises: [{ sets: [{ completedAt: null }] }] }),
    ]
    expect(previousSessionOf(sessions, current)).toBeNull()
  })

  it('passes over a session cut short after the warm-up', () => {
    const warmupOnly = log('warmup', '2026-12-05', {
      exercises: [{ section: 'warmup', sets: [{ completedAt: '2026-12-05T10:05:00Z' }] }],
    })
    expect(previousSessionOf([log('last', '2026-12-01'), warmupOnly], current)?.id).toBe('last')
  })

  it('takes a session logged afterwards, without times', () => {
    expect(
      previousSessionOf([log('web', '2026-12-02', { startedAt: null, endedAt: null })], current)
        ?.id,
    ).toBe('web')
  })
})

describe('exerciseChanges', () => {
  it('compares the best done sets by estimated 1RM', () => {
    const change = changeOf(
      bench,
      [set({ reps: 6, weightKg: 100 }), set({ reps: 6, weightKg: 200, completedAt: null })],
      [set({ reps: 6, weightKg: 80 }), set({ reps: 3, weightKg: 70 })],
    )
    expect(change).toBeCloseTo(25)
  })

  it('has nothing without the exercise last time, or nothing done', () => {
    expect(
      exerciseChanges(session([entry(bench, [set({ reps: 5, weightKg: 50 })])]), before([]), best)
        .size,
    ).toBe(0)
    expect(
      changeOf(
        bench,
        [set({ reps: 5, weightKg: 50, completedAt: null })],
        [set({ reps: 5, weightKg: 50 })],
      ),
    ).toBe(undefined)
  })

  it('reads a faster pace as better', () => {
    const run = exercise('run', { trackingType: ExerciseTrackingType.DISTANCE })
    const change = changeOf(
      run,
      [set({ distanceM: 1000, durationSec: 250 })],
      [set({ distanceM: 1000, durationSec: 300 })],
    )
    expect(change).toBeCloseTo(20)
  })

  it('compares only within a variant, the normal one first', () => {
    const normal = set({ reps: 10 })
    const tempo = (reps: number) => set({ reps, variant: 'Tempo' })
    expect(changeOf(pullUp, [tempo(8)], [normal])).toBe(undefined)
    expect(changeOf(pullUp, [tempo(8)], [normal, tempo(6)])).toBeCloseTo(33.33, 1)
    expect(changeOf(pullUp, [set({ reps: 9 }), tempo(8)], [normal, tempo(6)])).toBeCloseTo(-10)
  })

  it('does not compare across a change of movement', () => {
    const changed = exercise('bench', {
      coachNotes: [{ text: '', at: '', movementChangedOn: '2026-12-05' }] as NonNullable<
        Exercise['coachNotes']
      >,
    })
    expect(movementChangedOn(changed)).toBe('2026-12-05')
    expect(
      changeOf(changed, [set({ reps: 5, weightKg: 90 })], [set({ reps: 5, weightKg: 80 })]),
    ).toBe(undefined)
  })

  it('never shows progress for more assistance', () => {
    const assisted = (reps: number, weightKg: number) => set({ reps, weightKg })
    // More reps, or as many, with more help: nothing to say.
    expect(changeOf(pullUp, [assisted(10, -20)], [assisted(8, -10)])).toBe(undefined)
    expect(changeOf(pullUp, [assisted(8, -20)], [set({ reps: 8 })])).toBe(undefined)
    // Fewer reps even helped more is a step back.
    expect(changeOf(pullUp, [assisted(6, -20)], [assisted(8, -10)])).toBeCloseTo(-25)
    // Less help for more reps is progress.
    expect(changeOf(pullUp, [assisted(10, -5)], [assisted(8, -10)])).toBeCloseTo(25)
  })

  it('never compares a warm-up or stretches', () => {
    expect(changeOf(pullUp, [set({ reps: 10 })], [set({ reps: 5 })], 'warmup')).toBe(undefined)
    expect(changeOf(pullUp, [set({ reps: 10 })], [set({ reps: 5 })], 'stretch')).toBe(undefined)
  })

  it('follows the best hold in skill work, apart from training', () => {
    const now = [set({ holdSec: 12 }), set({ holdSec: 9 })]
    expect(changeOf(pullUp, now, [set({ holdSec: 10 })], 'skill')).toBeCloseTo(20)
    expect(
      exerciseChanges(
        session([entry(pullUp, now, 'skill')]),
        before([entry(pullUp, [set({ reps: 8 })])]),
        best,
      ).size,
    ).toBe(0)
  })
})

describe('the lines and the verdict', () => {
  const dips = exercise('dips')
  const curl = exercise('curl')
  const handstand = exercise('Handstand')
  const entries = [
    entry(bench, []),
    entry(bench, []),
    entry(dips, []),
    entry(curl, [], 'skill'),
    entry(handstand, []),
  ]
  const changes = new Map([
    ['bench:standard', 40],
    ['dips:standard', -3],
    ['curl:skill', 80],
    ['Handstand:standard', -90],
  ])

  it("takes the mean of a superset's members, leaving out those without a change", () => {
    expect(
      blockChange([entry(bench, []), entry(dips, []), entry(exercise('new'), [])], changes),
    ).toBeCloseTo(18.5)
    expect(blockChange([entry(exercise('new'), [])], changes)).toBeNull()
  })

  it('caps each exercise, counts it once and leaves out what does not count', () => {
    expect(sessionVerdict(entries, changes)).toBeCloseTo((STEP_CAP_PERCENT - 3) / 2)
  })

  it('has no verdict when nothing compares', () => {
    expect(sessionVerdict(entries, new Map([['curl:skill', 5]]))).toBeNull()
  })

  it('reads a change that rounds to 0 % as the same', () => {
    expect(trendOf(0.4)).toEqual({ trend: 'same', percent: 0 })
    expect(trendOf(-0.4)).toEqual({ trend: 'same', percent: 0 })
    expect(trendOf(5.6)).toEqual({ trend: 'up', percent: 6 })
    expect(trendOf(-7.2)).toEqual({ trend: 'down', percent: 7 })
  })

  it('draws the longer bar full', () => {
    expect(barShares(25)).toEqual({ before: 0.8, now: 1 })
    expect(barShares(-20)).toEqual({ before: 1, now: 0.8 })
    expect(barShares(-150)).toEqual({ before: 1, now: 0 })
  })
})

describe('sessionTotals', () => {
  it('counts done sets and reps × load, without warm-up and stretches', () => {
    expect(
      sessionTotals([
        entry(bench, [
          set({ reps: 10, weightKg: 50 }),
          set({ reps: 10, weightKg: 50, completedAt: null }),
        ]),
        entry(pullUp, [set({ reps: 8, weightKg: -20 }), set({ reps: 8 })]),
        entry(bench, [set({ reps: 10, weightKg: 20 })], 'warmup'),
        entry(pullUp, [set({ durationSec: 30 })], 'stretch'),
        // Attempts are not repetitions of a load.
        entry(pullUp, [set({ reps: 5, weightKg: 10 })], 'skill'),
      ]),
    ).toEqual({ sets: 4, volumeKg: 500 })
  })
})

describe('workedMuscles', () => {
  it('gathers what was done, primary winning, warm-up left out', () => {
    const muscled = (id: string, primary: string[], secondary: string[]) =>
      exercise(id, { muscles: { primary, secondary } as NonNullable<Exercise['muscles']> })
    const done = [set({ reps: 1 })]
    expect(
      workedMuscles([
        entry(muscled('a', ['chest'], ['triceps']), done),
        entry(muscled('b', ['triceps'], ['chest', 'abs']), done),
        entry(muscled('c', ['quads'], []), done, 'warmup'),
        entry(muscled('d', ['calves'], []), [set({ completedAt: null })]),
      ]),
    ).toEqual({ primary: ['chest', 'triceps'], secondary: ['abs'] })
  })
})

describe('setsAlike', () => {
  it('tells sets that read as one line', () => {
    expect(setsAlike([set({ reps: 8, weightKg: 5 }), set({ reps: 8, weightKg: 5 })])).toBe(true)
    expect(setsAlike([set({ reps: 8 }), set({ reps: 7 })])).toBe(false)
    expect(setsAlike([set({ reps: 8 }), set({ reps: 8, variant: 'Tempo' })])).toBe(false)
    expect(setsAlike([])).toBe(false)
  })
})
