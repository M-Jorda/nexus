import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

const TEST_EMAIL = `test-users-${randomUUID()}@example.com`
const TEST_PASSWORD = 'correct-horse-battery-staple'

describe('users routes (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let accessToken: string

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    const { hashPassword } = await import('../../../src/lib/password.js')

    app = buildApp()
    await app.ready()

    const passwordHash = await hashPassword(TEST_PASSWORD)
    const user = await app.prisma.user.create({ data: { email: TEST_EMAIL, passwordHash } })
    userId = user.id

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: TEST_EMAIL, password: TEST_PASSWORD },
    })
    accessToken = loginRes.json().data.accessToken
  })

  afterAll(async () => {
    await app.redis.del(`refresh:${userId}`)
    await app.prisma.user.delete({ where: { id: userId } })
    await app.close()
  })

  function authHeaders(): { authorization: string } {
    return { authorization: `Bearer ${accessToken}` }
  }

  it('GET /users/me returns the profile with null nutritionTargets by default', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/users/me', headers: authHeaders() })

    expect(res.statusCode).toBe(200)
    const body = res.json().data
    expect(body.id).toBe(userId)
    expect(body.nutritionTargets).toBeNull()
    expect(body).not.toHaveProperty('passwordHash')
  })

  it('PUT /users/me/nutrition-targets sets targets, reflected on a subsequent GET /users/me', async () => {
    const putRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/users/me/nutrition-targets',
      headers: authHeaders(),
      payload: { calories: 2000, protein: 150, carbs: 200, fat: 65 },
    })
    expect(putRes.statusCode).toBe(200)
    expect(putRes.json().data.nutritionTargets).toEqual({ calories: 2000, protein: 150, carbs: 200, fat: 65 })

    const getRes = await app.inject({ method: 'GET', url: '/api/v1/users/me', headers: authHeaders() })
    expect(getRes.json().data.nutritionTargets).toEqual({ calories: 2000, protein: 150, carbs: 200, fat: 65 })
  })

  it('Mel 2026-10-06: the training profile is saved, kept by other edits, and bounded', async () => {
    const trainingProfile = {
      goals: ['skills', 'muscle'],
      level: 'intermediate',
      equipment: ['bodyweight', 'pullup_bar', 'dumbbells'],
      place: 'home',
      minutes: 45,
      perWeek: 4,
      notes: 'Épaule droite fragile',
    }
    const put = (payload: unknown) =>
      app.inject({ method: 'PUT', url: '/api/v1/users/me/personal-info', headers: authHeaders(), payload })
    expect((await put({ trainingProfile })).statusCode).toBe(200)
    // Another field alone: the profile stays.
    expect((await put({ stepsGoal: 9000 })).statusCode).toBe(200)
    const me = await app.inject({ method: 'GET', url: '/api/v1/users/me', headers: authHeaders() })
    expect(me.json().data.personalInfo.trainingProfile).toEqual(trainingProfile)

    const bad = await put({ trainingProfile: { ...trainingProfile, equipment: ['jetpack'] } })
    expect(bad.statusCode).toBe(400)
  })

  it('rejects users routes with TOKEN_EXPIRED when called with no Authorization header', async () => {
    const responses = await Promise.all([
      app.inject({ method: 'GET', url: '/api/v1/users/me' }),
      app.inject({
        method: 'PUT',
        url: '/api/v1/users/me/nutrition-targets',
        payload: { calories: 2000, protein: 150, carbs: 200, fat: 65 },
      }),
    ])
    for (const res of responses) {
      expect(res.statusCode).toBe(401)
      expect(res.json().error.code).toBe('TOKEN_EXPIRED')
    }
  })
})
