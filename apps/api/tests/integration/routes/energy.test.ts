import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'
import { stepsNetKcal, workoutNetKcal } from '../../../src/lib/energy-model.js'

loadRealEnv()

// Story 13.1 — PUT /activity/daily and GET /energy/estimate.
describe('activity + energy routes (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let token: string

  const auth = () => ({ authorization: `Bearer ${token}` })
  const day = (offset: number) =>
    new Date(Date.UTC(2026, 7, 1) + offset * 86_400_000).toISOString().slice(0, 10)

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
    const user = await app.prisma.user.create({
      data: { email: `test-energy-${randomUUID()}@example.com`, passwordHash: 'unused' },
    })
    userId = user.id
    // Signed directly: /auth/login is rate-limited.
    token = app.jwt.sign({ sub: userId, type: 'access' })
  })

  afterAll(async () => {
    await app.prisma.dailyActivity.deleteMany({ where: scopedTo(userId) })
    await app.prisma.weightLog.deleteMany({ where: scopedTo(userId) })
    await app.prisma.mealEntry.deleteMany({ where: scopedTo(userId) })
    await app.prisma.workoutLog.deleteMany({ where: scopedTo(userId) })
    await app.prisma.exercise.deleteMany({ where: scopedTo(userId) })
    await app.prisma.user.delete({ where: { id: userId } })
    await app.close()
  })

  it('upserts daily activity; a scale weigh-in never duplicates a manual one and updates itself', async () => {
    await app.prisma.weightLog.create({
      data: { userId, date: new Date(`${day(0)}T00:00:00Z`), weightKg: 80 },
    })
    const push = (activeKcal: number, weightKg: number) =>
      app.inject({
        method: 'PUT',
        url: '/api/v1/activity/daily',
        headers: auth(),
        payload: {
          days: [
            { date: day(1), steps: 9000, activeKcal, restingHeartRate: 55, sleepMinutes: 420 },
          ],
          weights: [
            { date: day(0), weightKg: 99 },
            { date: day(1), weightKg },
          ],
        },
      })

    expect((await push(400, 79.8)).json().data).toEqual({ days: 1, weights: 1, workouts: 0, sessions: 0 })
    expect((await push(450, 79.6)).statusCode).toBe(200)

    const activity = await app.prisma.dailyActivity.findMany({ where: scopedTo(userId) })
    expect(activity).toHaveLength(1)
    expect(activity[0]).toMatchObject({
      steps: 9000,
      activeKcal: 450,
      restingHeartRate: 55,
      sleepMinutes: 420,
    })

    const weights = await app.prisma.weightLog.findMany({
      where: scopedTo(userId),
      orderBy: { date: 'asc' },
    })
    expect(weights.map((w) => [w.weightKg, w.source])).toEqual([
      [80, 'manual'],
      [79.6, 'healthconnect'],
    ])
  })

  it('a push only updates the fields it carries (an unread field keeps its value)', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/v1/activity/daily',
      headers: auth(),
      payload: { days: [{ date: day(1), steps: 10000 }] },
    })
    expect(res.statusCode).toBe(200)
    const [row] = await app.prisma.dailyActivity.findMany({ where: scopedTo(userId) })
    expect(row).toMatchObject({ steps: 10000, activeKcal: 450, sleepMinutes: 420 })
  })

  it('a corrected scale weigh-in becomes manual; a deleted one stays hidden and is not recreated', async () => {
    const scale = await app.prisma.weightLog.findFirstOrThrow({
      where: { userId, source: 'healthconnect' },
    })
    const put = await app.inject({
      method: 'PUT',
      url: `/api/v1/weight/${scale.id}`,
      headers: auth(),
      payload: { date: day(1), weightKg: 79.5 },
    })
    expect(put.statusCode).toBe(200)
    const push = () =>
      app.inject({
        method: 'PUT',
        url: '/api/v1/activity/daily',
        headers: auth(),
        payload: {
          days: [],
          weights: [
            { date: day(1), weightKg: 70 },
            { date: day(2), weightKg: 79.4 },
          ],
        },
      })
    await push()
    expect(
      (await app.prisma.weightLog.findUniqueOrThrow({ where: { id: scale.id } })).weightKg,
    ).toBe(79.5)

    const day2 = await app.prisma.weightLog.findFirstOrThrow({
      where: { userId, source: 'healthconnect' },
    })
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/v1/weight/${day2.id}`, headers: auth() }))
        .statusCode,
    ).toBe(200)
    await push()
    const logs = (
      await app.inject({ method: 'GET', url: '/api/v1/weight/logs', headers: auth() })
    ).json().data as Array<{
      date: string
    }>
    expect(logs.map((log) => log.date)).not.toContain(day(2))
    expect(
      await app.prisma.weightLog.count({
        where: { userId, date: new Date(`${day(2)}T00:00:00Z`) },
      }),
    ).toBe(1)
  })

  it('lists the stored activity of the last days', async () => {
    // Dated today (the listing is relative to the real clock).
    const today = new Date().toISOString().slice(0, 10)
    await app.inject({
      method: 'PUT',
      url: '/api/v1/activity/daily',
      headers: auth(),
      payload: { days: [{ date: today, steps: 1234, totalKcal: 2100 }] },
    })
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/activity/daily?days=1',
      headers: auth(),
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data).toEqual([
      expect.objectContaining({ date: today, steps: 1234, totalKcal: 2100 }),
    ])
  })

  it('rejects an out-of-range value', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/v1/activity/daily',
      headers: auth(),
      payload: { days: [{ date: day(2), restingHeartRate: 5 }] },
    })
    expect(res.statusCode).toBe(400)
  })

  it('says what is missing instead of estimating without a profile', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/energy/estimate?to=${day(10)}`,
      headers: auth(),
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data).toMatchObject({ days: [], calibration: null })
    expect(res.json().data.missing).toEqual(
      expect.arrayContaining(['heightCm', 'dateOfBirth', 'sex']),
    )
  })

  it('estimates each day once the profile is filled', async () => {
    await app.prisma.user.update({
      where: { id: userId },
      // 1000 kcal is under 60 % of the metabolism: a half-logged day unless
      // said complete (2026-10-04) — said so here, a real deficit day.
      data: {
        personalInfo: {
          heightCm: 180,
          sex: 'Homme',
          dateOfBirth: '1990-06-15',
          intakeOverrides: { [day(3)]: true },
        },
      },
    })
    await app.prisma.mealEntry.create({
      data: {
        userId,
        date: new Date(`${day(3)}T00:00:00Z`),
        mealType: 'lunch',
        food: 'Test',
        calories: 1000,
        protein: 0,
        carbs: 0,
        fat: 0,
        quantity: 1,
        unit: 'g',
      },
    })

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/energy/estimate?to=${day(10)}&days=10`,
      headers: auth(),
    })
    expect(res.statusCode).toBe(200)
    const data = res.json().data
    expect(data.missing).toEqual([])
    expect(data.days).toHaveLength(10)
    const stepsDay = data.days.find((d: { date: string }) => d.date === day(1))
    // (corrected to 79.5 and steps updated by the earlier tests) — the
    // activity comes from the steps; the watch's 450 is only reported.
    expect(stepsDay).toMatchObject({
      activitySource: 'steps',
      watchKcal: 450,
      steps: 10000,
      measuredWeightKg: 79.5,
    })
    // Costed at the smoothed trend weight (returned rounded to 0.1 kg).
    expect(
      Math.abs(stepsDay.activityKcal - stepsNetKcal(10000, 180, stepsDay.trendWeightKg)),
    ).toBeLessThanOrEqual(1)
    // After the last weigh-in, a day with 1000 kcal eaten projects a loss —
    // seen the next morning (a day's estimate is its morning, 2026-10-21).
    const mealDay = data.days.find((d: { date: string }) => d.date === day(3))
    const nextMorning = data.days.find((d: { date: string }) => d.date === day(4))
    expect(mealDay.projected).toBe(true)
    expect(nextMorning.estimatedWeightKg).toBeLessThan(mealDay.estimatedWeightKg)
    expect(nextMorning.estimatedWeightKg).toBeLessThan(stepsDay.estimatedWeightKg)
    expect(data.calibration.basis).toBe('formula')
  })

  // Mel, 2026-09-28 — the watch's heart rate weighs a session's calories.
  it("stores a session's heart rate and costs the session with it", async () => {
    const exercise = await app.prisma.exercise.create({
      data: {
        userId,
        name: 'Développé couché',
        nameKey: 'développé couché',
        trackingType: 'WEIGHT_REPS',
      },
    })
    const start = new Date(`${day(5)}T10:00:00Z`)
    const workout = await app.prisma.workoutLog.create({
      data: {
        userId,
        date: new Date(`${day(5)}T00:00:00Z`),
        name: 'Haut du corps',
        startedAt: start,
        endedAt: new Date(start.getTime() + 3_600_000),
        exercises: {
          create: [
            {
              exerciseId: exercise.id,
              position: 0,
              sets: { create: [{ position: 0, reps: 8, weightKg: 60, completedAt: start }] },
            },
          ],
        },
      },
    })
    const activityOn = async () =>
      (
        await app.inject({
          method: 'GET',
          url: `/api/v1/energy/estimate?to=${day(10)}&days=10`,
          headers: auth(),
        })
      )
        .json()
        .data.days.find((d: { date: string }) => d.date === day(5))
    const fixed = await activityOn()
    expect(fixed.activitySource).toBe('workouts')

    const put = await app.inject({
      method: 'PUT',
      url: '/api/v1/activity/daily',
      headers: auth(),
      payload: {
        days: [{ date: day(5), restingHeartRate: 60 }],
        // The second: someone else's or not synced yet — skipped.
        workouts: [
          { workoutId: workout.id, avgHeartRate: 121, maxHeartRate: 150 },
          { workoutId: randomUUID(), avgHeartRate: 121, maxHeartRate: 150 },
        ],
      },
    })
    expect(put.statusCode).toBe(200)
    expect(put.json().data.workouts).toBe(1)
    expect(await app.prisma.workoutLog.findUnique({ where: { id: workout.id } })).toMatchObject({
      avgHeartRate: 121,
      maxHeartRate: 150,
    })

    const measured = await activityOn()
    const expected = workoutNetKcal(
      {
        startedAt: start.toISOString(),
        endedAt: new Date(start.getTime() + 3_600_000).toISOString(),
        heartRate: { avgBpm: 121, maxBpm: 150, restingBpm: 60, age: 36 },
        exercises: [
          {
            name: 'Développé couché',
            trackingType: 'WEIGHT_REPS',
            sets: [{ completed: true, distanceM: null, durationSec: null }],
          },
        ],
      },
      79.5,
    )
    expect(measured.activityKcal).toBeCloseTo(expected, 0)
    // A moderate session for the heart: below the fixed 5 MET.
    expect(measured.activityKcal).toBeLessThan(fixed.activityKcal)

    const bad = await app.inject({
      method: 'PUT',
      url: '/api/v1/activity/daily',
      headers: auth(),
      payload: {
        days: [],
        workouts: [{ workoutId: workout.id, avgHeartRate: 400, maxHeartRate: 150 }],
      },
    })
    expect(bad.statusCode).toBe(400)
  })

  it("2026-09-30: stores the watch's other data and its own workouts, counts a run once", async () => {
    const at = (hours: number) => new Date(`${day(20)}T${String(hours).padStart(2, '0')}:00:00Z`).toISOString()
    const run = {
      id: `hc-run-${randomUUID()}`,
      date: day(20),
      startAt: at(7),
      endAt: at(8),
      kind: 'run',
      exerciseType: 56,
      title: null,
      source: 'com.xiaomi.wearable',
      avgHeartRate: 150,
      maxHeartRate: 175,
      distanceM: 10_000,
      elevationM: 40,
      activeKcal: 700,
      steps: 9_000,
      linkedWorkoutId: null,
      route: [
        { lat: 48.85, lng: 2.35, alt: 35 },
        { lat: 48.86, lng: 2.36 },
      ],
    }
    const linked = { ...run, id: `hc-gym-${randomUUID()}`, kind: 'other', exerciseType: 70, linkedWorkoutId: randomUUID(), route: null }
    const estimateOn = async () =>
      (
        await app.inject({ method: 'GET', url: `/api/v1/energy/estimate?to=${day(25)}&days=10`, headers: auth() })
      )
        .json()
        .data.days.find((d: { date: string }) => d.date === day(20))
    await app.inject({
      method: 'PUT',
      url: '/api/v1/activity/daily',
      headers: auth(),
      payload: { days: [{ date: day(20), steps: 12_000 }] },
    })
    const before = await estimateOn()

    const put = await app.inject({
      method: 'PUT',
      url: '/api/v1/activity/daily',
      headers: auth(),
      payload: {
        days: [
          {
            date: day(20),
            distanceM: 11_000,
            elevationM: 60,
            deepSleepMinutes: 70,
            remSleepMinutes: 90,
            lightSleepMinutes: 250,
            awakeMinutes: 15,
            spo2Avg: 95.5,
            spo2Min: 89,
          },
        ],
        sessions: [run, linked],
      },
    })
    expect(put.statusCode).toBe(200)
    expect(put.json().data.sessions).toBe(2)
    expect(await app.prisma.dailyActivity.findFirst({ where: { userId, date: new Date(`${day(20)}T00:00:00Z`) } })).toMatchObject({
      steps: 12_000,
      elevationM: 60,
      deepSleepMinutes: 70,
      spo2Min: 89,
    })
    // The run's extra over walking (0.5 kcal/kg/km × 10 km) and the climb raise the day;
    // the session covering a NEXUS workout doesn't.
    const after = await estimateOn()
    expect(after.activityKcal).toBeGreaterThan(before.activityKcal + 300)

    // Sent again without its route: the route stays.
    await app.inject({
      method: 'PUT',
      url: '/api/v1/activity/daily',
      headers: auth(),
      payload: { days: [], sessions: [{ ...run, route: undefined, avgHeartRate: 152 }] },
    })
    const stored = await app.prisma.watchSession.findUniqueOrThrow({ where: { id: run.id } })
    expect(stored.avgHeartRate).toBe(152)
    expect(stored.route).toEqual(run.route)

    // Someone else's session id: left alone.
    const other = await app.prisma.user.create({
      data: { email: `test-energy-o-${randomUUID()}@example.com`, passwordHash: 'unused' },
    })
    await app.inject({
      method: 'PUT',
      url: '/api/v1/activity/daily',
      headers: { authorization: `Bearer ${app.jwt.sign({ sub: other.id, type: 'access' })}` },
      payload: { days: [], sessions: [{ ...run, distanceM: 1 }] },
    })
    expect((await app.prisma.watchSession.findUniqueOrThrow({ where: { id: run.id } })).distanceM).toBe(10_000)
    await app.prisma.user.delete({ where: { id: other.id } })

    // A new phone gets them back.
    const snapshot = await app.inject({
      method: 'GET',
      url: '/api/v1/sync/snapshot?tables=watch_session,daily_activity',
      headers: auth(),
    })
    expect(snapshot.statusCode).toBe(200)
    const data = snapshot.json().data
    expect(data.watch_session.map((s: { id: string }) => s.id).sort()).toEqual([run.id, linked.id].sort())
    expect(data.watch_session.find((s: { id: string }) => s.id === run.id)).toMatchObject({ kind: 'run', route: run.route })
    expect(data.daily_activity.find((d: { date: string }) => d.date === day(20))).toMatchObject({ spo2Avg: 95.5 })
  })

})
