import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

const TEST_EMAIL = `test-workouts-${randomUUID()}@example.com`
const OTHER_EMAIL = `test-workouts-other-${randomUUID()}@example.com`
const TEST_PASSWORD = 'correct-horse-battery-staple'
const DONE = '2026-09-23T10:00:00.000Z'

interface ApiExercise {
  id: string
  name: string
  trackingType: string
}

describe('workouts routes (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherUserId: string
  let accessToken: string
  let otherAccessToken: string
  let catalog: Map<string, ApiExercise>
  let otherCatalog: Map<string, ApiExercise>

  async function login(email: string): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password: TEST_PASSWORD },
    })
    return res.json().data.accessToken
  }

  async function loadCatalog(token: string): Promise<Map<string, ApiExercise>> {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/exercises',
      headers: authHeaders(token),
    })
    return new Map((res.json().data as ApiExercise[]).map((e) => [e.name, e]))
  }

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    const { hashPassword } = await import('../../../src/lib/password.js')

    app = buildApp()
    await app.ready()

    const passwordHash = await hashPassword(TEST_PASSWORD)
    userId = (await app.prisma.user.create({ data: { email: TEST_EMAIL, passwordHash } })).id
    otherUserId = (await app.prisma.user.create({ data: { email: OTHER_EMAIL, passwordHash } })).id
    accessToken = await login(TEST_EMAIL)
    otherAccessToken = await login(OTHER_EMAIL)
    catalog = await loadCatalog(accessToken)
    otherCatalog = await loadCatalog(otherAccessToken)
  })

  afterAll(async () => {
    const ids = [userId, otherUserId]
    // WorkoutLog before Exercise: WorkoutExercise -> Exercise is NO ACTION.
    await app.prisma.workoutLog.deleteMany({ where: { userId: { in: ids } } })
    await app.prisma.exercise.deleteMany({ where: { userId: { in: ids } } })
    await app.redis.del(`refresh:${userId}`)
    await app.redis.del(`refresh:${otherUserId}`)
    await app.prisma.user.deleteMany({ where: { id: { in: ids } } })
    await app.close()
  })

  function authHeaders(token: string = accessToken): { authorization: string } {
    return { authorization: `Bearer ${token}` }
  }

  function exerciseId(name: string, from = catalog): string {
    const exercise = from.get(name)
    if (!exercise) throw new Error(`${name} missing from seeded catalog`)
    return exercise.id
  }

  async function createWorkout(
    payload: Record<string, unknown> = { date: '2026-09-23', name: 'Push' },
    token = accessToken,
  ) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/workouts',
      headers: authHeaders(token),
      payload,
    })
    expect(res.statusCode).toBe(200)
    return res.json().data
  }

  function put(id: string, payload: Record<string, unknown>, token = accessToken) {
    return app.inject({
      method: 'PUT',
      url: `/api/v1/workouts/${id}`,
      headers: authHeaders(token),
      payload,
    })
  }

  it('AC4: creates a workout with an empty exercise tree', async () => {
    const workout = await createWorkout({
      date: '2026-09-23',
      name: 'Push',
      startedAt: '2026-09-23T09:00:00.000Z',
    })
    expect(workout).toMatchObject({
      userId,
      date: '2026-09-23',
      name: 'Push',
      startedAt: '2026-09-23T09:00:00.000Z',
      endedAt: null,
      note: null,
      perceivedEffort: null,
      exercises: [],
    })
  })

  it('stores soreness (0–3) and its note, and rejects an out-of-range level', async () => {
    const workout = await createWorkout()
    const ok = await put(workout.id, { soreness: 2, sorenessNote: '  quadris, dos  ' })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().data).toMatchObject({ soreness: 2, sorenessNote: 'quadris, dos' })

    const bad = await put(workout.id, { soreness: 4 })
    expect(bad.statusCode).toBe(400)
  })

  it('AC4: rejects an invalid create body', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/workouts',
      headers: authHeaders(),
      payload: { date: '2026-02-30', name: 'Push' },
    })
    expect(res.statusCode).toBe(400)
  })

  it('AC5: saves a mixed strength/calisthenics/cardio tree in order and returns it', async () => {
    const workout = await createWorkout()
    const res = await put(workout.id, {
      endedAt: '2026-09-23T10:04:00.000Z',
      startedAt: '2026-09-23T09:00:00.000Z',
      note: 'Bonne séance',
      perceivedEffort: 8,
      exercises: [
        {
          exerciseId: exerciseId('Développé couché'),
          sets: [
            { reps: 8, weightKg: 80, completedAt: DONE },
            { reps: 7, weightKg: 80, rpe: 9, completedAt: DONE },
            { reps: 6, weightKg: 75 },
          ],
        },
        {
          exerciseId: exerciseId('Dips'),
          note: 'lesté',
          sets: [{ reps: 10, weightKg: 10, completedAt: DONE }],
        },
        {
          exerciseId: exerciseId('Tractions'),
          sets: [{ reps: 6, weightKg: -20, completedAt: DONE }],
        },
        { exerciseId: exerciseId('Gainage'), sets: [{ durationSec: 60, completedAt: DONE }] },
        {
          exerciseId: exerciseId('Course à pied'),
          sets: [{ distanceM: 5000, durationSec: 1620, elevationM: 40, completedAt: DONE }],
        },
      ],
    })
    expect(res.statusCode).toBe(200)

    const fetched = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/workouts/${workout.id}`,
        headers: authHeaders(),
      })
    ).json().data
    expect(fetched).toMatchObject({
      note: 'Bonne séance',
      perceivedEffort: 8,
      endedAt: '2026-09-23T10:04:00.000Z',
    })
    expect(
      fetched.exercises.map((e: { position: number; exercise: ApiExercise }) => [
        e.position,
        e.exercise.name,
      ]),
    ).toEqual([
      [0, 'Développé couché'],
      [1, 'Dips'],
      [2, 'Tractions'],
      [3, 'Gainage'],
      [4, 'Course à pied'],
    ])
    const bench = fetched.exercises[0]
    expect(bench.exercise.trackingType).toBe('WEIGHT_REPS')
    expect(bench.sets.map((s: { position: number; reps: number }) => [s.position, s.reps])).toEqual(
      [
        [0, 8],
        [1, 7],
        [2, 6],
      ],
    )
    expect(bench.sets[2].completedAt).toBeNull()
    expect(bench.sets[1]).toMatchObject({ rpe: 9, completedAt: DONE, distanceM: null })
    expect(fetched.exercises[1].note).toBe('lesté')
    expect(fetched.exercises[2].sets[0].weightKg).toBe(-20)
    expect(fetched.exercises[4].sets[0]).toMatchObject({
      distanceM: 5000,
      durationSec: 1620,
      elevationM: 40,
    })
  })

  it('AC5: replacing the tree drops exercises and sets that are no longer sent', async () => {
    const workout = await createWorkout()
    await put(workout.id, {
      exercises: [
        { exerciseId: exerciseId('Squat'), sets: [{ reps: 5, weightKg: 100, completedAt: DONE }] },
        {
          exerciseId: exerciseId('Leg curl'),
          sets: [{ reps: 12, weightKg: 40, completedAt: DONE }],
        },
      ],
    })
    const res = await put(workout.id, {
      exercises: [{ exerciseId: exerciseId('Leg curl'), sets: [] }],
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data.exercises).toHaveLength(1)
    expect(res.json().data.exercises[0]).toMatchObject({ position: 0, sets: [] })

    const orphanSets = await app.prisma.workoutSet.count({
      where: { workoutExercise: { workoutLogId: workout.id } },
    })
    expect(orphanSets).toBe(0)
  })

  it('AC5: a metadata-only PUT leaves the tree untouched', async () => {
    const workout = await createWorkout()
    await put(workout.id, {
      exercises: [{ exerciseId: exerciseId('Pompes'), sets: [{ reps: 20, completedAt: DONE }] }],
    })
    const res = await put(workout.id, { name: 'Push renamed' })
    expect(res.json().data.name).toBe('Push renamed')
    expect(res.json().data.exercises).toHaveLength(1)
  })

  it('AC5: a stale expectedUpdatedAt yields 409 and writes nothing; the fresh one succeeds', async () => {
    const workout = await createWorkout()
    const first = await put(workout.id, {
      exercises: [
        { exerciseId: exerciseId('Squat'), sets: [{ reps: 5, weightKg: 100, completedAt: DONE }] },
      ],
      expectedUpdatedAt: workout.updatedAt,
    })
    expect(first.statusCode).toBe(200)

    const stale = await put(workout.id, {
      exercises: [],
      expectedUpdatedAt: workout.updatedAt,
    })
    expect(stale.statusCode).toBe(409)
    expect(stale.json().error.code).toBe('WORKOUT_CONFLICT')

    const current = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/workouts/${workout.id}`,
        headers: authHeaders(),
      })
    ).json().data
    expect(current.exercises).toHaveLength(1)

    // An exercises-only write with a fresh token must not falsely conflict.
    const fresh = await put(workout.id, { exercises: [], expectedUpdatedAt: current.updatedAt })
    expect(fresh.statusCode).toBe(200)
  })

  it('AC6: rejects a set whose fields do not match the exercise tracking type, writing nothing', async () => {
    const workout = await createWorkout()
    await put(workout.id, {
      exercises: [
        { exerciseId: exerciseId('Squat'), sets: [{ reps: 5, weightKg: 100, completedAt: DONE }] },
      ],
    })

    const res = await put(workout.id, {
      exercises: [
        { exerciseId: exerciseId('Squat'), sets: [{ reps: 5, weightKg: 100, completedAt: DONE }] },
        { exerciseId: exerciseId('Développé couché'), sets: [{ reps: 8, weightKg: -10 }] },
      ],
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('INVALID_SET_FOR_EXERCISE')
    expect(res.json().error.message).toContain('exercises[1].sets[0]')
    expect(res.json().error.message).toContain('weightKg')

    const current = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/workouts/${workout.id}`,
        headers: authHeaders(),
      })
    ).json().data
    expect(current.exercises).toHaveLength(1)
  })

  it('AC6: rejects a completed set without any value', async () => {
    const workout = await createWorkout()
    const res = await put(workout.id, {
      exercises: [{ exerciseId: exerciseId('Course à pied'), sets: [{ rpe: 7, completedAt: DONE }] }],
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('INVALID_SET_FOR_EXERCISE')
  })

  it("AC6: rejects an exercise from another user's catalog", async () => {
    const workout = await createWorkout()
    const res = await put(workout.id, {
      exercises: [{ exerciseId: exerciseId('Squat', otherCatalog), sets: [] }],
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('EXERCISE_NOT_FOUND')
  })

  it('AC5: rejects endedAt before startedAt within one body', async () => {
    const workout = await createWorkout()
    const res = await put(workout.id, {
      startedAt: '2026-09-23T10:00:00Z',
      endedAt: '2026-09-23T09:59:59.000Z',
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('INVALID_SESSION_TIMES')
  })

  it('AC5: rejects an endedAt-only PUT earlier than the stored startedAt, writing nothing', async () => {
    const workout = await createWorkout({
      date: '2026-09-23',
      name: 'Push',
      startedAt: '2026-09-23T10:00:00.000Z',
    })
    const res = await put(workout.id, {
      endedAt: '2026-09-23T09:00:00.000Z',
      note: 'should not persist',
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('INVALID_SESSION_TIMES')
    const current = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/workouts/${workout.id}`,
        headers: authHeaders(),
      })
    ).json().data
    expect(current).toMatchObject({ endedAt: null, note: null })
  })

  it('accepts ISO timestamps with a UTC offset', async () => {
    const workout = await createWorkout({
      date: '2026-09-23',
      name: 'Push',
      startedAt: '2026-09-23T10:00:00+02:00',
    })
    expect(workout.startedAt).toBe('2026-09-23T08:00:00.000Z')
    const res = await put(workout.id, {
      endedAt: '2026-09-23T11:00:00+02:00',
      exercises: [
        {
          exerciseId: exerciseId('Pompes'),
          sets: [{ reps: 20, completedAt: '2026-09-23T10:30:00+02:00' }],
        },
      ],
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data.exercises[0].sets[0].completedAt).toBe('2026-09-23T08:30:00.000Z')
  })

  it('rejects the pre-Epic-12 exerciseSets payload instead of silently saving nothing', async () => {
    const workout = await createWorkout()
    const res = await put(workout.id, {
      exerciseSets: [{ exercise: 'Bench press', sets: 4, reps: 8, weight: 80 }],
      expectedUpdatedAt: workout.updatedAt,
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('VALIDATION_ERROR')
    const current = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/workouts/${workout.id}`,
        headers: authHeaders(),
      })
    ).json().data
    expect(current.updatedAt).toBe(workout.updatedAt)
  })

  it('an exercises-only PUT without expectedUpdatedAt still bumps updatedAt, so a later stale CAS is caught', async () => {
    const workout = await createWorkout()
    const res = await put(workout.id, {
      exercises: [{ exerciseId: exerciseId('Pompes'), sets: [] }],
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data.updatedAt).not.toBe(workout.updatedAt)

    const stale = await put(workout.id, { exercises: [], expectedUpdatedAt: workout.updatedAt })
    expect(stale.statusCode).toBe(409)
  })

  it('concurrent exercises-only PUTs without CAS serialize: last writer wins, trees never merge', async () => {
    const workout = await createWorkout()
    const [first, second] = await Promise.all([
      put(workout.id, {
        exercises: [
          {
            exerciseId: exerciseId('Squat'),
            sets: [{ reps: 5, weightKg: 100, completedAt: DONE }],
          },
          { exerciseId: exerciseId('Leg curl'), sets: [] },
        ],
      }),
      put(workout.id, {
        exercises: [
          {
            exerciseId: exerciseId('Développé couché'),
            sets: [{ reps: 8, weightKg: 80, completedAt: DONE }],
          },
          { exerciseId: exerciseId('Dips'), sets: [] },
        ],
      }),
    ])
    expect([first.statusCode, second.statusCode]).toEqual([200, 200])

    const current = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/workouts/${workout.id}`,
        headers: authHeaders(),
      })
    ).json().data
    const names = current.exercises.map((e: { exercise: ApiExercise }) => e.exercise.name)
    expect([
      ['Squat', 'Leg curl'],
      ['Développé couché', 'Dips'],
    ]).toContainEqual(names)
    expect(current.exercises.map((e: { position: number }) => e.position)).toEqual([0, 1])
  })

  it('optimistic concurrency: two concurrent PUTs on the same expectedUpdatedAt resolve to exactly one 200 and one 409', async () => {
    const workout = await createWorkout()
    const [firstRes, secondRes] = await Promise.all([
      put(workout.id, {
        exercises: [
          {
            exerciseId: exerciseId('Développé couché'),
            sets: [{ reps: 8, weightKg: 80, completedAt: DONE }],
          },
        ],
        expectedUpdatedAt: workout.updatedAt,
      }),
      put(workout.id, {
        exercises: [
          {
            exerciseId: exerciseId('Développé militaire'),
            sets: [{ reps: 10, weightKg: 40, completedAt: DONE }],
          },
        ],
        expectedUpdatedAt: workout.updatedAt,
      }),
    ])
    expect([firstRes.statusCode, secondRes.statusCode].sort()).toEqual([200, 409])
    const loser = firstRes.statusCode === 409 ? firstRes : secondRes
    expect(loser.json().error.code).toBe('WORKOUT_CONFLICT')

    const current = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/workouts/${workout.id}`,
        headers: authHeaders(),
      })
    ).json().data
    expect(current.exercises).toHaveLength(1)
  })

  it('TOCTOU: a concurrent PUT and DELETE resolve serially — no crash, a loser gets WORKOUT_NOT_FOUND, a successful DELETE always wins', async () => {
    const workout = await createWorkout()
    const [putRes, deleteRes] = await Promise.all([
      put(workout.id, {
        name: 'Renamed mid-race',
        exercises: [{ exerciseId: exerciseId('Squat'), sets: [] }],
      }),
      app.inject({
        method: 'DELETE',
        url: `/api/v1/workouts/${workout.id}`,
        headers: authHeaders(),
      }),
    ])
    // Either order is a legitimate serialization: DELETE first (PUT loses
    // with 404) or PUT first then DELETE (both 200). Never a 500.
    for (const res of [putRes, deleteRes]) {
      expect([200, 404]).toContain(res.statusCode)
      if (res.statusCode === 404) {
        expect(res.json().error.code).toBe('WORKOUT_NOT_FOUND')
      }
    }
    expect(deleteRes.statusCode === 200 || putRes.statusCode === 200).toBe(true)
    if (deleteRes.statusCode === 200) {
      const after = await app.inject({
        method: 'GET',
        url: `/api/v1/workouts/${workout.id}`,
        headers: authHeaders(),
      })
      expect(after.statusCode).toBe(404)
    }
  })

  it('review: the full-tree PUT keeps client-supplied ids and tombstones the rows it drops', async () => {
    const workout = await createWorkout()
    const first = await put(workout.id, {
      exercises: [
        {
          exerciseId: exerciseId('Squat'),
          sets: [
            { reps: 5, weightKg: 100, completedAt: DONE },
            { reps: 5, weightKg: 100 },
          ],
        },
        { exerciseId: exerciseId('Dips'), sets: [{ reps: 10 }] },
      ],
    })
    const [squat, dips] = first.json().data.exercises
    const second = await put(workout.id, {
      expectedUpdatedAt: first.json().data.updatedAt,
      exercises: [
        {
          id: squat.id,
          exerciseId: exerciseId('Squat'),
          sets: [{ id: squat.sets[0].id, reps: 6, weightKg: 100, completedAt: DONE }],
        },
      ],
    })
    expect(second.statusCode).toBe(200)
    const entry = second.json().data.exercises[0]
    expect(entry.id).toBe(squat.id)
    expect(entry.sets).toHaveLength(1)
    expect(entry.sets[0]).toMatchObject({ id: squat.sets[0].id, reps: 6 })
    const tombstoned = await app.prisma.trainingTombstone.findMany({
      where: { entityId: { in: [dips.id, dips.sets[0].id, squat.sets[1].id] } },
    })
    expect(tombstoned).toHaveLength(3)

    // A dropped (tombstoned) id can't be resurrected through the web either.
    const resurrect = await put(workout.id, {
      exercises: [{ id: dips.id, exerciseId: exerciseId('Dips'), sets: [] }],
    })
    expect(resurrect.statusCode).toBe(400)
    expect(resurrect.json().error.code).toBe('INVALID_TREE_ID')
  })

  it("review: the full-tree PUT rejects another workout's row ids", async () => {
    const a = await createWorkout()
    const b = await createWorkout()
    const aTree = (
      await put(a.id, {
        exercises: [{ exerciseId: exerciseId('Squat'), sets: [{ reps: 5, weightKg: 100 }] }],
      })
    ).json().data
    const res = await put(b.id, {
      exercises: [{ id: aTree.exercises[0].id, exerciseId: exerciseId('Squat'), sets: [] }],
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('INVALID_TREE_ID')
  })

  it('AC4: lists workouts by date descending with their trees', async () => {
    const older = await createWorkout({ date: '2026-01-01', name: 'Old' })
    const newer = await createWorkout({ date: '2026-12-31', name: 'New' })
    await put(newer.id, {
      exercises: [
        { exerciseId: exerciseId('Squat'), sets: [{ reps: 5, weightKg: 100, completedAt: DONE }] },
      ],
    })

    const list = (
      await app.inject({ method: 'GET', url: '/api/v1/workouts', headers: authHeaders() })
    ).json().data
    const dates = list.map((w: { date: string }) => w.date)
    expect(dates).toEqual([...dates].sort().reverse())
    expect(list[0].id).toBe(newer.id)
    expect(list[0].exercises[0].sets).toHaveLength(1)
    expect(list.at(-1).id).toBe(older.id)
    expect(list.every((w: { userId: string }) => w.userId === userId)).toBe(true)
  })

  it("AC4: another user's workout is not found for get, put and delete", async () => {
    const workout = await createWorkout()
    const get = await app.inject({
      method: 'GET',
      url: `/api/v1/workouts/${workout.id}`,
      headers: authHeaders(otherAccessToken),
    })
    expect(get.statusCode).toBe(404)
    const update = await put(workout.id, { name: 'Hijacked' }, otherAccessToken)
    expect(update.statusCode).toBe(404)
    const del = await app.inject({
      method: 'DELETE',
      url: `/api/v1/workouts/${workout.id}`,
      headers: authHeaders(otherAccessToken),
    })
    expect(del.statusCode).toBe(404)
  })

  it('AC4: delete cascades to exercises and sets but keeps catalog exercises', async () => {
    const workout = await createWorkout()
    await put(workout.id, {
      exercises: [
        { exerciseId: exerciseId('Squat'), sets: [{ reps: 5, weightKg: 100, completedAt: DONE }] },
      ],
    })

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/workouts/${workout.id}`,
      headers: authHeaders(),
    })
    expect(res.statusCode).toBe(200)
    expect(await app.prisma.workoutExercise.count({ where: { workoutLogId: workout.id } })).toBe(0)
    expect(await app.prisma.exercise.count({ where: { id: exerciseId('Squat') } })).toBe(1)
  })

  it('rejects every workouts route with TOKEN_EXPIRED when called with no Authorization header', async () => {
    const responses = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/workouts',
        payload: { date: '2026-09-23', name: 'x' },
      }),
      app.inject({ method: 'GET', url: '/api/v1/workouts' }),
      app.inject({ method: 'GET', url: '/api/v1/workouts/some-id' }),
      app.inject({ method: 'PUT', url: '/api/v1/workouts/some-id', payload: {} }),
      app.inject({ method: 'DELETE', url: '/api/v1/workouts/some-id' }),
    ])
    for (const res of responses) {
      expect(res.statusCode).toBe(401)
      expect(res.json().error.code).toBe('TOKEN_EXPIRED')
    }
  })
})
