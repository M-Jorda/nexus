import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

describe('exercises routes (integration, real Postgres)', () => {
  let app: FastifyInstance
  const createdUserIds: string[] = []

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
  })

  afterAll(async () => {
    // WorkoutLog first: WorkoutExercise -> Exercise is NO ACTION.
    await app.prisma.workoutLog.deleteMany({ where: { userId: { in: createdUserIds } } })
    await app.prisma.exercise.deleteMany({ where: { userId: { in: createdUserIds } } })
    await app.prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
    await app.close()
  })

  // A fresh user per test: seeding is per-user state, so tests must not
  // share a catalog. Tokens are signed directly (same payload as
  // auth-service.ts) rather than via POST /auth/login, whose 10 req/min rate
  // limit this many users would trip.
  async function newUser(): Promise<{ id: string; headers: { authorization: string } }> {
    const email = `test-exercises-${randomUUID()}@example.com`
    const user = await app.prisma.user.create({ data: { email, passwordHash: 'unused' } })
    createdUserIds.push(user.id)
    const accessToken = app.jwt.sign({ sub: user.id, type: 'access' })
    return { id: user.id, headers: { authorization: `Bearer ${accessToken}` } }
  }

  async function listExercises(headers: { authorization: string }, query = '') {
    const res = await app.inject({ method: 'GET', url: `/api/v1/exercises${query}`, headers })
    expect(res.statusCode).toBe(200)
    return res.json().data as Array<{
      id: string
      name: string
      trackingType: string
      restSeconds: number | null
      isSeeded: boolean
      archived: boolean
    }>
  }

  it('AC2: seeds the catalog on first read, sorted by name, with tracking types', async () => {
    const { headers } = await newUser()
    const exercises = await listExercises(headers)

    expect(exercises).toHaveLength(53)
    const names = exercises.map((e) => e.name)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'fr')))
    expect(exercises.find((e) => e.name === 'Squat')?.trackingType).toBe('WEIGHT_REPS')
    expect(exercises.find((e) => e.name === 'Tractions')?.trackingType).toBe('BODYWEIGHT_REPS')
    expect(exercises.find((e) => e.name === 'Gainage')?.trackingType).toBe('DURATION')
    expect(exercises.find((e) => e.name === 'Course à pied')?.trackingType).toBe('DISTANCE')
    expect(exercises.every((e) => e.isSeeded && !e.archived)).toBe(true)
    // Rest-timer defaults (FR-30): heavy compound 120 s, other lifts 90 s, holds 60 s, cardio none.
    expect(exercises.find((e) => e.name === 'Squat')?.restSeconds).toBe(120)
    expect(exercises.find((e) => e.name === 'Curl biceps')?.restSeconds).toBe(90)
    expect(exercises.find((e) => e.name === 'Tractions')?.restSeconds).toBe(90)
    expect(exercises.find((e) => e.name === 'Gainage')?.restSeconds).toBe(60)
    expect(exercises.find((e) => e.name === 'Course à pied')?.restSeconds).toBeNull()
  })

  it('AC2: a custom exercise created before the first read keeps its name; the seed skips the catalog entry it collides with', async () => {
    const { headers } = await newUser()
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/exercises',
      headers,
      payload: { name: 'squat', trackingType: 'WEIGHT_REPS' },
    })
    expect(created.statusCode).toBe(200)

    const exercises = await listExercises(headers)
    const squats = exercises.filter((e) => e.name.toLowerCase() === 'squat')
    expect(squats).toHaveLength(1)
    expect(squats[0]).toMatchObject({ name: 'squat', isSeeded: false })
    expect(exercises).toHaveLength(53)
  })

  it('AC3: concurrent creates differing only by case yield exactly one exercise', async () => {
    const { id, headers } = await newUser()
    const [a, b] = await Promise.all(
      ['Squat bulgare', 'squat BULGARE'].map((name) =>
        app.inject({
          method: 'POST',
          url: '/api/v1/exercises',
          headers,
          payload: { name, trackingType: 'WEIGHT_REPS' },
        }),
      ),
    )
    expect([a!.statusCode, b!.statusCode].sort()).toEqual([200, 409])
    expect(
      await app.prisma.exercise.count({ where: { userId: id, nameKey: 'squat bulgare' } }),
    ).toBe(1)
  })

  it('AC3: an NFD-encoded name is the same exercise as its NFC form', async () => {
    const { headers } = await newUser()
    await listExercises(headers)
    const nfd = 'Développé couché'.normalize('NFD')
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/exercises',
      headers,
      payload: { name: nfd, trackingType: 'WEIGHT_REPS' },
    })
    expect(res.statusCode).toBe(409)
    expect(res.json().error.code).toBe('EXERCISE_NAME_TAKEN')
  })

  it('AC2: a second read and concurrent first reads create no duplicates', async () => {
    const { id, headers } = await newUser()
    await Promise.all([listExercises(headers), listExercises(headers), listExercises(headers)])
    const first = await app.prisma.exercise.count({ where: { userId: id } })
    await listExercises(headers)
    expect(await app.prisma.exercise.count({ where: { userId: id } })).toBe(first)
  })

  it('AC2: does not re-seed a renamed or archived seeded exercise', async () => {
    const { id, headers } = await newUser()
    const exercises = await listExercises(headers)
    const squat = exercises.find((e) => e.name === 'Squat')!
    const plank = exercises.find((e) => e.name === 'Gainage')!

    await app.inject({
      method: 'PUT',
      url: `/api/v1/exercises/${squat.id}`,
      headers,
      payload: { name: 'Squat barre' },
    })
    await app.inject({
      method: 'PUT',
      url: `/api/v1/exercises/${plank.id}`,
      headers,
      payload: { archived: true },
    })

    const after = await listExercises(headers)
    expect(after.some((e) => e.name === 'Squat')).toBe(false)
    expect(after.some((e) => e.name === 'Squat barre')).toBe(true)
    expect(after.some((e) => e.name === 'Gainage')).toBe(false)
    expect(await app.prisma.exercise.count({ where: { userId: id, name: 'Squat' } })).toBe(0)

    const withArchived = await listExercises(headers, '?includeArchived=true')
    expect(withArchived.find((e) => e.name === 'Gainage')?.archived).toBe(true)
  })

  it('AC3: creates a custom exercise and rejects a case-insensitive duplicate name', async () => {
    const { headers } = await newUser()
    await listExercises(headers)

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/exercises',
      headers,
      payload: { name: 'Planche lestée', trackingType: 'DURATION', restSeconds: 120 },
    })
    expect(created.statusCode).toBe(200)
    expect(created.json().data).toMatchObject({
      name: 'Planche lestée',
      trackingType: 'DURATION',
      restSeconds: 120,
      isSeeded: false,
    })

    const dup = await app.inject({
      method: 'POST',
      url: '/api/v1/exercises',
      headers,
      payload: { name: 'squat', trackingType: 'WEIGHT_REPS' },
    })
    expect(dup.statusCode).toBe(409)
    expect(dup.json().error.code).toBe('EXERCISE_NAME_TAKEN')
  })

  it('AC3: rejects renaming onto an existing name', async () => {
    const { headers } = await newUser()
    const exercises = await listExercises(headers)
    const squat = exercises.find((e) => e.name === 'Squat')!
    const res = await app.inject({
      method: 'PUT',
      url: `/api/v1/exercises/${squat.id}`,
      headers,
      payload: { name: 'DIPS' },
    })
    expect(res.statusCode).toBe(409)
    expect(res.json().error.code).toBe('EXERCISE_NAME_TAKEN')
  })

  it('AC3: allows changing trackingType, unused or used (Mel, 2026-09-29)', async () => {
    const { headers } = await newUser()
    const exercises = await listExercises(headers)
    const dips = exercises.find((e) => e.name === 'Dips')!

    const unused = await app.inject({
      method: 'PUT',
      url: `/api/v1/exercises/${dips.id}`,
      headers,
      payload: { trackingType: 'WEIGHT_REPS', restSeconds: 150 },
    })
    expect(unused.statusCode).toBe(200)
    expect(unused.json().data).toMatchObject({ trackingType: 'WEIGHT_REPS', restSeconds: 150 })

    const workout = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/workouts',
        headers,
        payload: { date: '2026-09-23', name: 'Push' },
      })
    ).json().data
    const setup = await app.inject({
      method: 'PUT',
      url: `/api/v1/workouts/${workout.id}`,
      headers,
      payload: { exercises: [{ exerciseId: dips.id, sets: [{ reps: 8, weightKg: 10 }] }] },
    })
    expect(setup.statusCode).toBe(200)

    const used = await app.inject({
      method: 'PUT',
      url: `/api/v1/exercises/${dips.id}`,
      headers,
      payload: { trackingType: 'DURATION' },
    })
    // Mel, 2026-09-29: the type may change once used; its sets stay valid.
    expect(used.statusCode).toBe(200)
    expect(used.json().data).toMatchObject({ trackingType: 'DURATION' })

    // Other fields stay editable on a used exercise.
    const rename = await app.inject({
      method: 'PUT',
      url: `/api/v1/exercises/${dips.id}`,
      headers,
      payload: { name: 'Dips lestés' },
    })
    expect(rename.statusCode).toBe(200)
  })

  it("AC3: another user's exercise is not found", async () => {
    const owner = await newUser()
    const intruder = await newUser()
    const [first] = await listExercises(owner.headers)
    const res = await app.inject({
      method: 'PUT',
      url: `/api/v1/exercises/${first!.id}`,
      headers: intruder.headers,
      payload: { name: 'Hijacked' },
    })
    expect(res.statusCode).toBe(404)
    expect(res.json().error.code).toBe('EXERCISE_NOT_FOUND')
  })

  // --- Story 12.2: progression ------------------------------------------
  const DONE = '2026-09-23T10:00:00.000Z'

  async function logSession(
    headers: { authorization: string },
    date: string,
    exercises: Array<{ exerciseId: string; sets: Array<Record<string, unknown>> }>,
  ): Promise<string> {
    const workout = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/workouts',
        headers,
        payload: { date, name: `S ${date}` },
      })
    ).json().data
    const res = await app.inject({
      method: 'PUT',
      url: `/api/v1/workouts/${workout.id}`,
      headers,
      payload: { exercises },
    })
    expect(res.statusCode).toBe(200)
    return workout.id
  }

  async function progress(headers: { authorization: string }, exerciseId: string) {
    return app.inject({ method: 'GET', url: `/api/v1/exercises/${exerciseId}/progress`, headers })
  }

  it('12.2 AC1/AC2: WEIGHT_REPS series is one e1RM point per session, oldest first, ignoring 0-rep and planned sets', async () => {
    const { headers } = await newUser()
    const squat = (await listExercises(headers)).find((e) => e.name === 'Squat')!
    const late = await logSession(headers, '2026-09-20', [
      { exerciseId: squat.id, sets: [{ reps: 3, weightKg: 120, completedAt: DONE }] },
    ])
    const early = await logSession(headers, '2026-09-01', [
      {
        exerciseId: squat.id,
        sets: [
          { reps: 5, weightKg: 100, completedAt: DONE },
          { reps: 5, weightKg: 150 },
        ],
      },
    ])
    const middle = await logSession(headers, '2026-09-15', [
      { exerciseId: squat.id, sets: [{ reps: 1, weightKg: 130, completedAt: DONE }] },
    ])
    // Only a failed attempt and a planned set: no point for this session.
    await logSession(headers, '2026-09-10', [
      {
        exerciseId: squat.id,
        sets: [
          { reps: 0, weightKg: 140, completedAt: DONE },
          { reps: 5, weightKg: 110 },
        ],
      },
    ])

    const res = await progress(headers, squat.id)
    expect(res.statusCode).toBe(200)
    const body = res.json().data
    expect(body.metric).toBe('E1RM_KG')
    expect(body.exercise.name).toBe('Squat')
    expect(
      body.points.map((p: { workoutId: string; date: string }) => [p.workoutId, p.date]),
    ).toEqual([
      [early, '2026-09-01'],
      [middle, '2026-09-15'],
      [late, '2026-09-20'],
    ])
    expect(body.points[0].value).toBeCloseTo(100 * (1 + 5 / 30), 6)
    // A true single is its own 1RM.
    expect(body.points[1].value).toBe(130)
    expect(body.points[2].value).toBeCloseTo(120 * (1 + 3 / 30), 6)
    expect(body.points[0].bestSet).toMatchObject({ reps: 5, weightKg: 100 })
  })

  it('12.2 AC1: BODYWEIGHT_REPS series reports max reps, the heavier set winning a tie', async () => {
    const { headers } = await newUser()
    const pullUps = (await listExercises(headers)).find((e) => e.name === 'Tractions')!
    await logSession(headers, '2026-09-05', [
      {
        exerciseId: pullUps.id,
        sets: [
          { reps: 8, weightKg: -20, completedAt: DONE },
          { reps: 8, weightKg: 10, completedAt: DONE },
          { reps: 6, weightKg: 20, completedAt: DONE },
        ],
      },
    ])
    const body = (await progress(headers, pullUps.id)).json().data
    expect(body.metric).toBe('MAX_REPS')
    expect(body.points[0].value).toBe(8)
    expect(body.points[0].bestSet.weightKg).toBe(10)
  })

  it('12.2 AC1: DISTANCE series reports the best pace (seconds per km)', async () => {
    const { headers } = await newUser()
    const run = (await listExercises(headers)).find((e) => e.name === 'Course à pied')!
    await logSession(headers, '2026-09-05', [
      {
        exerciseId: run.id,
        sets: [
          { distanceM: 5000, durationSec: 1620, completedAt: DONE },
          { distanceM: 1000, durationSec: 250, completedAt: DONE },
        ],
      },
    ])
    const body = (await progress(headers, run.id)).json().data
    expect(body.metric).toBe('BEST_PACE_SEC_PER_KM')
    expect(body.points).toHaveLength(1)
    expect(body.points[0].value).toBeCloseTo(250, 6)
  })

  it('12.2 AC3: an archived exercise keeps its history; another user gets 404', async () => {
    const owner = await newUser()
    const intruder = await newUser()
    const plank = (await listExercises(owner.headers)).find((e) => e.name === 'Gainage')!
    await logSession(owner.headers, '2026-09-05', [
      { exerciseId: plank.id, sets: [{ durationSec: 90, completedAt: DONE }] },
    ])
    await app.inject({
      method: 'PUT',
      url: `/api/v1/exercises/${plank.id}`,
      headers: owner.headers,
      payload: { archived: true },
    })

    const own = await progress(owner.headers, plank.id)
    expect(own.statusCode).toBe(200)
    expect(own.json().data.points[0].value).toBe(90)

    const other = await progress(intruder.headers, plank.id)
    expect(other.statusCode).toBe(404)
    expect(other.json().error.code).toBe('EXERCISE_NOT_FOUND')
  })

  it('AC7: deleting a user whose workouts reference their exercises succeeds', async () => {
    const { id, headers } = await newUser()
    const exercises = await listExercises(headers)
    const workout = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/workouts',
        headers,
        payload: { date: '2026-09-23', name: 'Legs' },
      })
    ).json().data
    const put = await app.inject({
      method: 'PUT',
      url: `/api/v1/workouts/${workout.id}`,
      headers,
      payload: {
        exercises: exercises.slice(0, 3).map((e) => ({ exerciseId: e.id, sets: [] })),
      },
    })
    expect(put.statusCode).toBe(200)

    // Dropped from cleanup up front: if the delete below fails, afterAll's
    // deleteMany still sweeps the user's workouts/exercises first.
    const result = app.prisma.user.delete({ where: { id } })
    await expect(result).resolves.toBeDefined()
    createdUserIds.splice(createdUserIds.indexOf(id), 1)
    expect(await app.prisma.exercise.count({ where: { userId: id } })).toBe(0)
  })
})
