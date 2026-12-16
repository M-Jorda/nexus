import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

// Story 12.3: training entities over POST /api/v1/sync — versioned
// idempotency keys ("<id>:<version>"), real deletes, parent-first batches.
describe('sync — training entities (integration, real Postgres)', () => {
  let app: FastifyInstance
  const userIds: string[] = []

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
  })

  afterAll(async () => {
    await app.prisma.syncOperation.deleteMany({ where: { userId: { in: userIds } } })
    await app.prisma.workoutLog.deleteMany({ where: { userId: { in: userIds } } })
    await app.prisma.exercise.deleteMany({ where: { userId: { in: userIds } } })
    await app.prisma.user.deleteMany({ where: { id: { in: userIds } } })
    await app.close()
  })

  async function newUser(): Promise<{ id: string; headers: { authorization: string } }> {
    const user = await app.prisma.user.create({
      data: { email: `test-sync-training-${randomUUID()}@example.com`, passwordHash: 'unused' },
    })
    userIds.push(user.id)
    return {
      id: user.id,
      headers: { authorization: `Bearer ${app.jwt.sign({ sub: user.id, type: 'access' })}` },
    }
  }

  let clock = Date.parse('2026-09-23T10:00:00.000Z')
  function op(
    entityType: string,
    entityId: string,
    payload: Record<string, unknown>,
    {
      version = 1,
      operationType = 'create',
      at,
    }: { version?: number; operationType?: string; at?: number } = {},
  ) {
    clock += 1000
    return {
      idempotencyKey: `${entityId}:${version}`,
      operationType,
      entityType,
      entityId,
      payload,
      clientTimestamp: new Date(at ?? clock).toISOString(),
    }
  }

  async function sync(headers: { authorization: string }, operations: unknown[]) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers,
      payload: { operations },
    })
    expect(res.statusCode).toBe(200)
    return res.json().data.results as Array<{
      idempotencyKey: string
      success: boolean
      error?: string
    }>
  }

  async function tree(headers: { authorization: string }, workoutId: string) {
    const res = await app.inject({ method: 'GET', url: `/api/v1/workouts/${workoutId}`, headers })
    return { status: res.statusCode, data: res.json().data }
  }

  // One fully offline session: custom exercise + log + 2 exercises + sets.
  function offlineSession() {
    const ids = {
      exercise: randomUUID(),
      log: randomUUID(),
      entryA: randomUUID(),
      entryB: randomUUID(),
      set1: randomUUID(),
      set2: randomUUID(),
      set3: randomUUID(),
    }
    const DONE = '2026-09-23T10:30:00+02:00'
    const operations = [
      op('exercise', ids.exercise, {
        name: 'Pompes archer',
        trackingType: 'BODYWEIGHT_REPS',
        restSeconds: 60,
        archived: false,
      }),
      op('workout_log', ids.log, {
        date: '2026-09-23',
        name: 'Salle',
        startedAt: '2026-09-23T10:00:00+02:00',
      }),
      op('workout_exercise', ids.entryA, {
        workoutLogId: ids.log,
        exerciseId: ids.exercise,
        position: 0,
      }),
      op('workout_exercise', ids.entryB, {
        workoutLogId: ids.log,
        exerciseId: ids.exercise,
        position: 1,
        note: 'finisher',
      }),
      op('workout_set', ids.set1, {
        workoutExerciseId: ids.entryA,
        position: 0,
        reps: 8,
        completedAt: DONE,
      }),
      op('workout_set', ids.set2, {
        workoutExerciseId: ids.entryA,
        position: 1,
        reps: 7,
        weightKg: -10,
        completedAt: DONE,
      }),
      op('workout_set', ids.set3, { workoutExerciseId: ids.entryB, position: 0, reps: 12 }),
    ]
    return { ids, operations }
  }

  it('AC5: a session created entirely offline syncs in one pass and matches the local tree', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()

    const results = await sync(headers, operations)
    expect(results.every((r) => r.success)).toBe(true)

    const { data } = await tree(headers, ids.log)
    expect(data).toMatchObject({ name: 'Salle', startedAt: '2026-09-23T08:00:00.000Z' })
    expect(data.exercises.map((e: { id: string; position: number }) => [e.id, e.position])).toEqual(
      [
        [ids.entryA, 0],
        [ids.entryB, 1],
      ],
    )
    expect(data.exercises[0].exercise).toMatchObject({
      id: ids.exercise,
      name: 'Pompes archer',
      trackingType: 'BODYWEIGHT_REPS',
    })
    expect(
      data.exercises[0].sets.map((s: { reps: number; weightKg: number | null }) => [
        s.reps,
        s.weightKg,
      ]),
    ).toEqual([
      [8, null],
      [7, -10],
    ])
    expect(data.exercises[1]).toMatchObject({
      note: 'finisher',
      sets: [{ reps: 12, completedAt: null }],
    })
  })

  it('AC3/AC4: an edit under a new version key applies; replaying an old key is a no-op', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()
    await sync(headers, operations)

    // Set checked off later, after a first sync: version 2.
    const edit = op(
      'workout_set',
      ids.set3,
      { workoutExerciseId: ids.entryB, position: 0, reps: 15, completedAt: '2026-09-23T11:00:00Z' },
      { version: 2 },
    )
    expect((await sync(headers, [edit]))[0]!.success).toBe(true)

    // The whole original batch is resent (lost ACK): must not revert the edit.
    await sync(headers, operations)
    const { data } = await tree(headers, ids.log)
    expect(data.exercises[1].sets[0]).toMatchObject({
      reps: 15,
      completedAt: '2026-09-23T11:00:00.000Z',
    })
  })

  it('AC4: an older clientTimestamp for the same entity is superseded (last-write-wins)', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()
    await sync(headers, operations)
    const late = op(
      'workout_log',
      ids.log,
      { date: '2026-09-23', name: 'Nouveau nom' },
      { version: 3, at: Date.parse('2026-09-24T00:00:00Z') },
    )
    const early = op(
      'workout_log',
      ids.log,
      { date: '2026-09-23', name: 'Ancien nom' },
      { version: 2, at: Date.parse('2026-09-23T12:00:00Z') },
    )
    await sync(headers, [late])
    expect((await sync(headers, [early]))[0]!.success).toBe(true)
    expect((await tree(headers, ids.log)).data.name).toBe('Nouveau nom')
  })

  it('AC4: a set that does not match its exercise tracking type is rejected', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()
    await sync(headers, operations)
    const [result] = await sync(headers, [
      op('workout_set', randomUUID(), {
        workoutExerciseId: ids.entryA,
        position: 2,
        // Completed without any value (any field is allowed since 2026-09-29).
        rpe: 7,
        completedAt: '2026-09-23T11:00:00.000Z',
      }),
    ])
    expect(result).toMatchObject({ success: false, error: 'INVALID_SET_FOR_EXERCISE' })
  })

  it('AC4: a child synced before its parent fails with PARENT_NOT_FOUND, then succeeds on retry with the same key', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()
    const setOp = operations[4]!
    const [early] = await sync(headers, [setOp])
    expect(early).toMatchObject({ success: false, error: 'PARENT_NOT_FOUND' })

    await sync(headers, operations.slice(0, 4))
    // Same idempotency key as the failed attempt: a recorded failure is retried.
    const [retry] = await sync(headers, [setOp])
    expect(retry).toMatchObject({ success: true })
    expect((await tree(headers, ids.log)).data.exercises[0].sets).toHaveLength(1)
  })

  it("AC4: writing under another user's workout log or exercise is FORBIDDEN", async () => {
    const owner = await newUser()
    const intruder = await newUser()
    const { ids, operations } = offlineSession()
    await sync(owner.headers, operations)

    const results = await sync(intruder.headers, [
      op('workout_exercise', randomUUID(), {
        workoutLogId: ids.log,
        exerciseId: ids.exercise,
        position: 5,
      }),
      op(
        'workout_set',
        ids.set1,
        {
          workoutExerciseId: ids.entryA,
          position: 0,
          reps: 99,
          completedAt: '2026-09-23T10:00:00Z',
        },
        { version: 9 },
      ),
      op('workout_log', ids.log, {}, { version: 9, operationType: 'delete' }),
    ])
    expect(results.map((r) => r.error)).toEqual(['FORBIDDEN', 'FORBIDDEN', 'FORBIDDEN'])
    const { data } = await tree(owner.headers, ids.log)
    expect(data.exercises[0].sets[0].reps).toBe(8)
  })

  it('AC4: deletes are idempotent; deleting an entry cascades its sets; deleting the log cascades everything', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()
    await sync(headers, operations)

    const delSet = op('workout_set', ids.set2, {}, { version: 2, operationType: 'delete' })
    const delEntry = op('workout_exercise', ids.entryB, {}, { version: 2, operationType: 'delete' })
    expect((await sync(headers, [delSet, delEntry])).every((r) => r.success)).toBe(true)
    // Deleting something already gone (new key) is still a success.
    expect(
      (
        await sync(headers, [
          op('workout_set', ids.set2, {}, { version: 3, operationType: 'delete' }),
        ])
      )[0]!.success,
    ).toBe(true)

    const { data } = await tree(headers, ids.log)
    expect(data.exercises).toHaveLength(1)
    expect(data.exercises[0].sets).toHaveLength(1)
    expect(await app.prisma.workoutSet.count({ where: { id: ids.set3 } })).toBe(0)

    expect(
      (
        await sync(headers, [
          op('workout_log', ids.log, {}, { version: 2, operationType: 'delete' }),
        ])
      )[0]!.success,
    ).toBe(true)
    expect((await tree(headers, ids.log)).status).toBe(404)
    expect(await app.prisma.workoutExercise.count({ where: { workoutLogId: ids.log } })).toBe(0)
  })

  it('AC4: deleting an exercise is rejected (archive instead)', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()
    await sync(headers, operations.slice(0, 1))
    const [result] = await sync(headers, [
      op('exercise', ids.exercise, {}, { version: 2, operationType: 'delete' }),
    ])
    expect(result).toMatchObject({ success: false, error: 'EXERCISE_DELETE_NOT_SUPPORTED' })

    const [archive] = await sync(headers, [
      op(
        'exercise',
        ids.exercise,
        { name: 'Pompes archer', trackingType: 'BODYWEIGHT_REPS', archived: true },
        { version: 3 },
      ),
    ])
    expect(archive!.success).toBe(true)
    expect(
      (await app.prisma.exercise.findUniqueOrThrow({ where: { id: ids.exercise } })).archivedAt,
    ).not.toBeNull()
  })

  it('AC4: a child write bumps the parent log updatedAt so a stale web CAS is caught', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()
    await sync(headers, operations)
    const before = (await tree(headers, ids.log)).data.updatedAt

    await sync(headers, [
      op(
        'workout_set',
        ids.set1,
        {
          workoutExerciseId: ids.entryA,
          position: 0,
          reps: 9,
          completedAt: '2026-09-23T10:00:00Z',
        },
        { version: 2 },
      ),
    ])
    const after = (await tree(headers, ids.log)).data.updatedAt
    expect(after).not.toBe(before)

    const stale = await app.inject({
      method: 'PUT',
      url: `/api/v1/workouts/${ids.log}`,
      headers,
      payload: { name: 'Web edit', expectedUpdatedAt: before },
    })
    expect(stale.statusCode).toBe(409)
  })

  it('review: an offline exercise whose name already exists (any case) is kept as "Name (2)" instead of blocking', async () => {
    const { headers } = await newUser()
    await app.inject({ method: 'GET', url: '/api/v1/exercises', headers }) // seeds "Squat"
    const id = randomUUID()
    const [result] = await sync(headers, [
      op('exercise', id, { name: 'SQUAT', trackingType: 'WEIGHT_REPS', archived: false }),
    ])
    expect(result!.success).toBe(true)
    expect((await app.prisma.exercise.findUniqueOrThrow({ where: { id } })).name).toBe('SQUAT (2)')
  })

  it('review AC5: create + edit + delete of never-synced rows in one batch syncs to the final local state', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()
    const DONE = '2026-09-23T10:40:00Z'
    const results = await sync(headers, [
      ...operations,
      // set3 edited twice locally before the first sync: only its newest key is sent in real life,
      // but a stale earlier key in the same batch must not win either.
      op(
        'workout_set',
        ids.set3,
        { workoutExerciseId: ids.entryB, position: 0, reps: 14, completedAt: DONE },
        { version: 2 },
      ),
      op('workout_set', ids.set2, {}, { version: 2, operationType: 'delete' }),
    ])
    expect(results.every((r) => r.success)).toBe(true)
    const { data } = await tree(headers, ids.log)
    expect(data.exercises[0].exercise).toMatchObject({ restSeconds: 60 })
    expect(data.exercises[0].sets).toHaveLength(1)
    expect(data.exercises[0].sets[0]).toMatchObject({
      reps: 8,
      completedAt: '2026-09-23T08:30:00.000Z',
    })
    expect(data.exercises[1].sets[0]).toMatchObject({
      reps: 14,
      completedAt: '2026-09-23T10:40:00.000Z',
    })
  })

  it('review: a child delete also bumps the parent log updatedAt', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()
    await sync(headers, operations)
    const before = (await tree(headers, ids.log)).data.updatedAt
    await sync(headers, [op('workout_set', ids.set1, {}, { version: 2, operationType: 'delete' })])
    expect((await tree(headers, ids.log)).data.updatedAt).not.toBe(before)
  })

  it('review: a replayed failure that fails differently reports the new error code', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()
    const setOp = op('workout_set', randomUUID(), {
      workoutExerciseId: ids.entryA,
      position: 5,
      rpe: 7,
      completedAt: '2026-09-23T11:00:00.000Z',
    })
    expect((await sync(headers, [setOp]))[0]).toMatchObject({
      success: false,
      error: 'PARENT_NOT_FOUND',
    })
    await sync(headers, operations)
    expect((await sync(headers, [setOp]))[0]).toMatchObject({
      success: false,
      error: 'INVALID_SET_FOR_EXERCISE',
    })
  })

  it("review: an entry of one's own log pointing at another user's exercise is FORBIDDEN", async () => {
    const owner = await newUser()
    const other = await newUser()
    const foreign = offlineSession()
    await sync(other.headers, foreign.operations.slice(0, 1))
    const mine = offlineSession()
    await sync(owner.headers, mine.operations.slice(1, 2))
    const [result] = await sync(owner.headers, [
      op('workout_exercise', randomUUID(), {
        workoutLogId: mine.ids.log,
        exerciseId: foreign.ids.exercise,
        position: 0,
      }),
    ])
    expect(result).toMatchObject({ success: false, error: 'FORBIDDEN' })
  })

  it('review: deleting an already-deleted log or entry is a success', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()
    await sync(headers, operations)
    const results = await sync(headers, [
      op('workout_exercise', ids.entryB, {}, { version: 2, operationType: 'delete' }),
      op('workout_exercise', ids.entryB, {}, { version: 3, operationType: 'delete' }),
      op('workout_log', ids.log, {}, { version: 2, operationType: 'delete' }),
      op('workout_log', ids.log, {}, { version: 3, operationType: 'delete' }),
    ])
    expect(results.every((r) => r.success)).toBe(true)
  })

  it('review: after a web DELETE, pending phone edits get ENTITY_DELETED / PARENT_DELETED instead of resurrecting', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()
    await sync(headers, operations)
    const del = await app.inject({ method: 'DELETE', url: `/api/v1/workouts/${ids.log}`, headers })
    expect(del.statusCode).toBe(200)

    const results = await sync(headers, [
      op('workout_log', ids.log, { date: '2026-09-23', name: 'Edited offline' }, { version: 5 }),
      op(
        'workout_set',
        ids.set1,
        {
          workoutExerciseId: ids.entryA,
          position: 0,
          reps: 10,
          completedAt: '2026-09-23T10:00:00Z',
        },
        { version: 5 },
      ),
      op('workout_set', randomUUID(), { workoutExerciseId: ids.entryA, position: 3, reps: 5 }),
    ])
    expect(results.map((r) => r.error)).toEqual([
      'ENTITY_DELETED',
      'ENTITY_DELETED',
      'PARENT_DELETED',
    ])
    expect((await tree(headers, ids.log)).status).toBe(404)
  })

  it('review: a web full-tree PUT that keeps ids leaves the phone free to keep editing; dropped rows are tombstoned', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()
    await sync(headers, operations)
    const current = (await tree(headers, ids.log)).data
    const put = await app.inject({
      method: 'PUT',
      url: `/api/v1/workouts/${ids.log}`,
      headers,
      payload: {
        expectedUpdatedAt: current.updatedAt,
        exercises: [
          {
            id: ids.entryA,
            exerciseId: ids.exercise,
            sets: [{ id: ids.set1, reps: 9, completedAt: '2026-09-23T10:00:00Z' }],
          },
        ],
      },
    })
    expect(put.statusCode).toBe(200)

    const results = await sync(headers, [
      op(
        'workout_set',
        ids.set1,
        {
          workoutExerciseId: ids.entryA,
          position: 0,
          reps: 11,
          completedAt: '2026-09-23T10:00:00Z',
        },
        { version: 9 },
      ),
      op(
        'workout_set',
        ids.set2,
        {
          workoutExerciseId: ids.entryA,
          position: 1,
          reps: 7,
          weightKg: -10,
          completedAt: '2026-09-23T10:00:00Z',
        },
        { version: 9 },
      ),
      op(
        'workout_set',
        ids.set3,
        { workoutExerciseId: ids.entryB, position: 0, reps: 12 },
        { version: 9 },
      ),
    ])
    expect(results.map((r) => r.error ?? 'ok')).toEqual(['ok', 'ENTITY_DELETED', 'ENTITY_DELETED'])
    expect((await tree(headers, ids.log)).data.exercises[0].sets[0].reps).toBe(11)
  })

  it('Mel 2026-10-06: muscles, the AI coach and the session review round-trip; an older app keeps them', async () => {
    const { headers } = await newUser()
    const exerciseId = randomUUID()
    const logId = randomUUID()
    const muscles = { primary: ['quads', 'glutes'], secondary: ['hamstrings'], by: 'ai', catalogId: 'Barbell_Full_Squat' }
    const coach = {
      kind: 'up',
      text: 'Passe à 62,5 kg, vise 8.',
      reason: '12 répétitions à 60 kg deux fois, RPE 7.',
      at: '2026-10-06T10:00:00.000Z',
      dismissed: false,
    }
    const coachReview = {
      summary: 'Bas du corps équilibré, un peu peu de mollets.',
      under: ['calves'],
      over: [],
      at: '2026-10-06T10:00:00.000Z',
    }
    const created = await sync(headers, [
      op('exercise', exerciseId, { name: 'Squat test', trackingType: 'WEIGHT_REPS', archived: false, muscles, coach }),
      op('workout_log', logId, { date: '2026-10-06', name: 'Bas du corps', coachReview }),
    ])
    expect(created.every((result) => result.success)).toBe(true)

    const read = async () => {
      const list = await app.inject({ method: 'GET', url: '/api/v1/exercises?includeArchived=true', headers })
      return {
        exercise: (list.json().data as Array<{ id: string }>).find((item) => item.id === exerciseId),
        log: (await tree(headers, logId)).data,
      }
    }
    let { exercise, log } = await read()
    expect(exercise).toMatchObject({ muscles, coach })
    expect(log.coachReview).toEqual(coachReview)

    // An older app sends neither: what the server has stays.
    const older = await sync(headers, [
      op('exercise', exerciseId, { name: 'Squat test', trackingType: 'WEIGHT_REPS', archived: false }, { version: 2 }),
      op('workout_log', logId, { date: '2026-10-06', name: 'Bas du corps' }, { version: 2 }),
    ])
    expect(older.every((result) => result.success)).toBe(true)
    ;({ exercise, log } = await read())
    expect(exercise).toMatchObject({ muscles, coach })
    expect(log.coachReview).toEqual(coachReview)

    // A muscle outside the list is refused.
    const [bad] = await sync(headers, [
      op(
        'exercise',
        exerciseId,
        { name: 'Squat test', trackingType: 'WEIGHT_REPS', archived: false, muscles: { ...muscles, primary: ['wings'] } },
        { version: 3 },
      ),
    ])
    expect(bad).toMatchObject({ success: false, error: 'VALIDATION_ERROR' })
  })

  it('Mel 2026-10-17: a deload or swap proposal and a lighter week round-trip', async () => {
    const { headers } = await newUser()
    const exerciseId = randomUUID()
    const logId = randomUUID()
    const coach = {
      kind: 'swap',
      text: 'Remplace par le développé incliné haltères, 3×8.',
      reason: 'STAGNATION : 80 kg pas dépassé depuis 5 séances (28 jours).',
      at: '2026-10-17T10:00:00.000Z',
      dismissed: false,
    }
    const coachReview = {
      summary: 'Record au squat ! Semaine plus légère conseillée.',
      under: [],
      over: [],
      at: '2026-10-17T10:00:00.000Z',
      lighterWeek: true,
    }
    const created = await sync(headers, [
      op('exercise', exerciseId, { name: 'Développé test', trackingType: 'WEIGHT_REPS', archived: false, coach }),
      op('workout_log', logId, { date: '2026-10-17', name: 'Haut du corps', coachReview }),
    ])
    expect(created.map((result) => result.error ?? 'ok')).toEqual(['ok', 'ok'])
    const list = await app.inject({ method: 'GET', url: '/api/v1/exercises?includeArchived=true', headers })
    expect((list.json().data as Array<{ id: string }>).find((item) => item.id === exerciseId)).toMatchObject({ coach })
    expect((await tree(headers, logId)).data.coachReview).toEqual(coachReview)
  })

  it('Mel 2026-10-23: what Mel explained to the coach round-trips; an older app keeps it', async () => {
    const { headers } = await newUser()
    const exerciseId = randomUUID()
    const coachNotes = [
      { at: '2026-10-23T09:00:00.000Z', text: 'Je descends en 3 s : plus dur, moins de reps.', movementChangedOn: '2026-10-14' },
      { at: '2026-10-23T09:05:00.000Z', text: 'Pas de douleur, je progresse.' },
    ]
    const base = { name: 'Développé notes', trackingType: 'WEIGHT_REPS', archived: false }
    const exerciseNow = async () =>
      ((await app.inject({ method: 'GET', url: '/api/v1/exercises?includeArchived=true', headers })).json()
        .data as Array<{ id: string }>).find((item) => item.id === exerciseId)
    expect((await sync(headers, [op('exercise', exerciseId, { ...base, coachNotes })]))[0]).toMatchObject({
      success: true,
    })
    expect(await exerciseNow()).toMatchObject({ coachNotes })
    // An app without the field leaves them as they are.
    await sync(headers, [op('exercise', exerciseId, { ...base, name: 'Développé notes 2' }, { version: 2 })])
    expect(await exerciseNow()).toMatchObject({ coachNotes })
    const bad = await sync(headers, [
      op('exercise', exerciseId, { ...base, coachNotes: [{ ...coachNotes[0], movementChangedOn: '14/10' }] }, { version: 3 }),
    ])
    expect(bad[0]).toMatchObject({ success: false, error: 'VALIDATION_ERROR' })
  })

  it('Mel 2026-10-23: a set variant round-trips; an older app keeps it; a too long one is refused', async () => {
    const { headers } = await newUser()
    const { ids, operations } = offlineSession()
    const withVariant = operations.map((operation) =>
      operation.entityId === ids.set1 ? { ...operation, payload: { ...operation.payload, variant: '1½' } } : operation,
    )
    expect((await sync(headers, withVariant)).every((result) => result.success)).toBe(true)
    const variants = async () =>
      (await tree(headers, ids.log)).data.exercises[0].sets.map((set: { variant: string | null }) => set.variant)
    expect(await variants()).toEqual(['1½', null])
    // An older app re-sends the set without the field: the variant stays.
    const set1 = { workoutExerciseId: ids.entryA, position: 0, reps: 9, completedAt: '2026-09-23T08:30:00.000Z' }
    await sync(headers, [op('workout_set', ids.set1, set1, { version: 2, operationType: 'update' })])
    expect(await variants()).toEqual(['1½', null])
    const [bad] = await sync(headers, [
      op('workout_set', ids.set1, { ...set1, variant: 'x'.repeat(41) }, { version: 3, operationType: 'update' }),
    ])
    expect(bad).toMatchObject({ success: false, error: 'VALIDATION_ERROR' })
  })

  it('Mel 2026-10-06: supersets round-trip; an older app keeps them', async () => {
    const { headers } = await newUser()
    const exerciseId = randomUUID()
    const logId = randomUUID()
    const [a, b] = [randomUUID(), randomUUID()]
    const supersetId = randomUUID()
    const created = await sync(headers, [
      op('exercise', exerciseId, { name: 'Tractions test', trackingType: 'BODYWEIGHT_REPS', archived: false }),
      op('workout_log', logId, { date: '2026-10-06', name: 'Haut du corps' }),
      op('workout_exercise', a, { workoutLogId: logId, exerciseId, position: 0, supersetId, restSeconds: 0 }),
      op('workout_exercise', b, { workoutLogId: logId, exerciseId, position: 1, supersetId, restSeconds: 90 }),
    ])
    expect(created.every((result) => result.success)).toBe(true)
    const entries = async () =>
      ((await tree(headers, logId)).data.exercises as Array<Record<string, unknown>>).map((entry) => ({
        supersetId: entry.supersetId,
        restSeconds: entry.restSeconds,
      }))
    expect(await entries()).toEqual([
      { supersetId, restSeconds: 0 },
      { supersetId, restSeconds: 90 },
    ])

    // An older app sends neither: what the server has stays.
    const older = await sync(headers, [
      op('workout_exercise', a, { workoutLogId: logId, exerciseId, position: 0 }, { version: 2 }),
    ])
    expect(older.every((result) => result.success)).toBe(true)
    expect((await entries())[0]).toEqual({ supersetId, restSeconds: 0 })

    // Out of the superset.
    const out = await sync(headers, [
      op(
        'workout_exercise',
        b,
        { workoutLogId: logId, exerciseId, position: 1, supersetId: null, restSeconds: null },
        { version: 2 },
      ),
    ])
    expect(out.every((result) => result.success)).toBe(true)
    expect((await entries())[1]).toEqual({ supersetId: null, restSeconds: null })

    // A rest past an hour is refused.
    const [bad] = await sync(headers, [
      op('workout_exercise', a, { workoutLogId: logId, exerciseId, position: 0, restSeconds: 4_000 }, { version: 3 }),
    ])
    expect(bad).toMatchObject({ success: false, error: 'VALIDATION_ERROR' })
  })

  it('Story 30.2: sections and holds round-trip, an older app keeps them, and warm-ups leave progression', async () => {
    const { headers } = await newUser()
    const exerciseId = randomUUID()
    const logId = randomUUID()
    const [warm, skill, main] = [randomUUID(), randomUUID(), randomUUID()]
    const [warmSet, skillSet, mainSet] = [randomUUID(), randomUUID(), randomUUID()]
    const DONE = '2026-12-08T10:30:00+01:00'
    const created = await sync(headers, [
      op('exercise', exerciseId, { name: 'Pompes sections', trackingType: 'BODYWEIGHT_REPS', archived: false }),
      op('workout_log', logId, { date: '2026-12-08', name: 'Sections' }),
      op('workout_exercise', warm, { workoutLogId: logId, exerciseId, position: 0, section: 'warmup' }),
      op('workout_exercise', skill, { workoutLogId: logId, exerciseId, position: 1, section: 'skill' }),
      op('workout_exercise', main, { workoutLogId: logId, exerciseId, position: 2, section: null }),
      // A warm-up item checked without any value.
      op('workout_set', warmSet, { workoutExerciseId: warm, position: 0, completedAt: DONE }),
      op('workout_set', skillSet, {
        workoutExerciseId: skill,
        position: 0,
        reps: 30,
        durationSec: 600,
        holdSec: 12,
        completedAt: DONE,
      }),
      op('workout_set', mainSet, { workoutExerciseId: main, position: 0, reps: 8, completedAt: DONE }),
    ])
    expect(created.map((result) => result.success)).toEqual(Array(8).fill(true))

    // Without any value, refused outside a warm-up or stretches.
    const [refused] = await sync(headers, [
      op('workout_set', randomUUID(), { workoutExerciseId: main, position: 1, completedAt: DONE }),
    ])
    expect(refused).toMatchObject({ success: false, error: 'INVALID_SET_FOR_EXERCISE' })

    // An older app sends neither field: what the server has stays.
    const older = await sync(headers, [
      op('workout_exercise', skill, { workoutLogId: logId, exerciseId, position: 1 }, { version: 2 }),
      op(
        'workout_set',
        skillSet,
        { workoutExerciseId: skill, position: 0, reps: 31, durationSec: 600, completedAt: DONE },
        { version: 2 },
      ),
    ])
    expect(older.every((result) => result.success)).toBe(true)

    const { data } = await tree(headers, logId)
    const entries = data.exercises as Array<{ section: string | null; sets: Array<{ holdSec: number | null }> }>
    expect(entries.map((entry) => entry.section)).toEqual(['warmup', 'skill', null])
    expect(entries[1]!.sets[0]).toMatchObject({ holdSec: 12, reps: 31 })

    // The 31 attempts are no record: only the training set counts.
    const progress = await app.inject({ method: 'GET', url: `/api/v1/exercises/${exerciseId}/progress`, headers })
    expect(progress.json().data.points).toMatchObject([{ value: 8 }])

    // A web save that says nothing of sections keeps them, and judges by them.
    const saved = await app.inject({
      method: 'PUT',
      url: `/api/v1/workouts/${logId}`,
      headers,
      payload: {
        exercises: [{ id: warm, exerciseId, sets: [{ id: warmSet, completedAt: DONE }] }],
      },
    })
    expect(saved.statusCode).toBe(200)
    expect(saved.json().data.exercises).toMatchObject([{ section: 'warmup' }])
  })

  // What mergeSameDaySessions (mobile) sends: sets aren't sent again, they follow
  // their entry — the source log's delete must not cascade onto them.
  it('Mel 2026-11-02: a merge moves an entry with its checked set; the false start goes', async () => {
    const { headers } = await newUser()
    const ids = {
      exercise: randomUUID(),
      source: randomUUID(),
      target: randomUUID(),
      moved: randomUUID(),
      empty: randomUUID(),
      own: randomUUID(),
      checked: randomUUID(),
      unchecked: randomUUID(),
      neverDone: randomUUID(),
      ownSet: randomUUID(),
    }
    const DONE = '2026-10-30T13:50:00+01:00'
    const session = { date: '2026-10-30', name: 'Core strength' }
    const created = await sync(headers, [
      op('exercise', ids.exercise, {
        name: 'Gainage',
        trackingType: 'BODYWEIGHT_REPS',
        restSeconds: 60,
        archived: false,
      }),
      op('workout_log', ids.source, { ...session, startedAt: '2026-10-30T13:46:00+01:00' }),
      op('workout_log', ids.target, { ...session, startedAt: '2026-10-30T14:17:00+01:00' }),
      op('workout_exercise', ids.moved, {
        workoutLogId: ids.source,
        exerciseId: ids.exercise,
        position: 0,
      }),
      op('workout_exercise', ids.empty, {
        workoutLogId: ids.source,
        exerciseId: ids.exercise,
        position: 1,
      }),
      op('workout_exercise', ids.own, {
        workoutLogId: ids.target,
        exerciseId: ids.exercise,
        position: 0,
      }),
      op('workout_set', ids.checked, {
        workoutExerciseId: ids.moved,
        position: 0,
        reps: 8,
        completedAt: DONE,
      }),
      op('workout_set', ids.unchecked, { workoutExerciseId: ids.moved, position: 1, reps: 8 }),
      op('workout_set', ids.neverDone, { workoutExerciseId: ids.empty, position: 0, reps: 8 }),
      op('workout_set', ids.ownSet, {
        workoutExerciseId: ids.own,
        position: 0,
        reps: 10,
        completedAt: DONE,
      }),
    ])
    expect(created.every((result) => result.success)).toBe(true)

    // The order planTrainingOperations gives: upserts, then deletes children first.
    const merged = await sync(headers, [
      op(
        'workout_exercise',
        ids.moved,
        { workoutLogId: ids.target, exerciseId: ids.exercise, position: 0 },
        { version: 2 },
      ),
      op(
        'workout_exercise',
        ids.own,
        { workoutLogId: ids.target, exerciseId: ids.exercise, position: 1 },
        { version: 2 },
      ),
      op('workout_set', ids.neverDone, {}, { version: 2, operationType: 'delete' }),
      op('workout_set', ids.unchecked, {}, { version: 2, operationType: 'delete' }),
      op('workout_exercise', ids.empty, {}, { version: 3, operationType: 'delete' }),
      op('workout_log', ids.source, {}, { version: 2, operationType: 'delete' }),
    ])
    expect(merged.every((result) => result.success)).toBe(true)

    expect((await tree(headers, ids.source)).status).toBe(404)
    const { data } = await tree(headers, ids.target)
    const exercises = data.exercises as Array<{ id: string; sets: Array<{ id: string }> }>
    expect(exercises.map((entry) => entry.id)).toEqual([ids.moved, ids.own])
    expect(exercises[0]!.sets.map((set) => set.id)).toEqual([ids.checked])
    expect(exercises[1]!.sets.map((set) => set.id)).toEqual([ids.ownSet])
  })

  it('AC4: unknown payload keys are rejected', async () => {
    const { headers } = await newUser()
    const [result] = await sync(headers, [
      op('workout_log', randomUUID(), { date: '2026-09-23', name: 'x', exerciseSets: [] }),
    ])
    expect(result).toMatchObject({ success: false, error: 'VALIDATION_ERROR' })
  })
})
