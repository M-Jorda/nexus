import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

const generateJson = vi.fn()
vi.mock('../../../src/services/ai/llm-chat-service.js', () => ({
  generateJson,
  generateChatCompletion: vi.fn(),
}))

// Epic 20 — the coach, on the real test Postgres, Gemini mocked.
describe('coach (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let token: string
  let otherToken: string
  let otherId: string
  let coach: typeof import('../../../src/services/coach-service.js')

  async function call(method: 'GET' | 'POST', url: string, t = token) {
    const res = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { authorization: `Bearer ${t}` },
    })
    return { status: res.statusCode, body: res.json() }
  }

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    coach = await import('../../../src/services/coach-service.js')
    app = buildApp()
    await app.ready()
    userId = (
      await app.prisma.user.create({
        data: {
          email: `test-coach-${randomUUID()}@example.com`,
          passwordHash: 'x',
          nutritionTargets: { calories: 2000, protein: 150, carbs: 200, fat: 60 },
        },
      })
    ).id
    otherId = (
      await app.prisma.user.create({
        data: { email: `test-coach-o-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
  })

  beforeEach(() => {
    generateJson.mockReset()
  })

  afterAll(async () => {
    for (const id of [userId, otherId]) {
      await app.prisma.coachAlert.deleteMany({ where: scopedTo(id) })
      await app.prisma.weeklyReview.deleteMany({ where: scopedTo(id) })
      await app.prisma.mealEntry.deleteMany({ where: scopedTo(id) })
      await app.prisma.note.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.delete({ where: { id } })
    }
    await app.close()
  })

  it('raises a phrased trend alert once per 7 days, with a template when Gemini is down', async () => {
    const now = new Date('2026-09-25T10:00:00Z')
    for (const day of ['2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24']) {
      await app.prisma.mealEntry.create({
        data: {
          userId,
          date: new Date(`${day}T00:00:00Z`),
          mealType: 'lunch',
          food: 'Pâtes',
          calories: 1800,
          protein: 90,
          carbs: 300,
          fat: 20,
          quantity: 400,
          unit: 'g',
        },
      })
    }
    generateJson.mockResolvedValueOnce({
      title: 'Les protéines, champion !',
      body: '90 g par jour pour 150 visés. Ajoute un skyr au goûter.',
    })
    expect(await coach.runTrendCheck(app.prisma, now, userId)).toBe(1)
    const [alert] = await app.prisma.coachAlert.findMany({ where: { userId } })
    expect(alert).toMatchObject({
      kind: 'protein_low',
      day: '2026-09-25',
      title: 'Les protéines, champion !',
    })
    const [, instruction] = generateJson.mock.calls[0] as [string, string]
    expect(instruction).toContain('motivant')

    expect(await coach.runTrendCheck(app.prisma, now, userId)).toBe(0)

    await app.prisma.coachAlert.deleteMany({ where: { userId } })
    generateJson.mockRejectedValueOnce(new Error('Gemini down'))
    expect(await coach.runTrendCheck(app.prisma, now, userId)).toBe(1)
    expect((await app.prisma.coachAlert.findFirstOrThrow({ where: { userId } })).title).toBe(
      'Protéines en retrait',
    )
  })

  it('writes the weekly review once, from the week', async () => {
    const sunday = new Date('2026-09-27T17:00:00Z')
    generateJson.mockResolvedValueOnce({
      title: 'Semaine solide !',
      wins: ['4 jours de repas suivis.'],
      improve: 'Protéines à 90 g.',
      tip: 'Un skyr par jour.',
      motivation: 'On attaque lundi !',
    })
    expect(await coach.runWeeklyReview(app.prisma, sunday, userId)).toBe('created')
    expect(await coach.runWeeklyReview(app.prisma, sunday, userId)).toBe('exists')
    const review = await app.prisma.weeklyReview.findFirstOrThrow({ where: { userId } })
    expect(review.weekStart).toBe('2026-09-21')
    expect(review.content).toMatchObject({ title: 'Semaine solide !', stats: { loggedDays: 4 } })
  })

  it('links a note about the body to training, and ignores other notes without asking the AI', async () => {
    const plain = await app.prisma.note.create({
      data: { userId, content: 'Réunion lundi avec Acme' },
    })
    expect(await coach.linkNoteToHealth(app.prisma, plain.id)).toBe(false)
    expect(generateJson).not.toHaveBeenCalled()

    const knee = await app.prisma.note.create({
      data: { userId, content: 'Encore mal au genou après les squats' },
    })
    generateJson.mockResolvedValueOnce({
      relevant: true,
      title: 'Ton genou et le squat',
      body: 'Deux notes après les jambes. Allège le squat cette semaine.',
    })
    expect(await coach.linkNoteToHealth(app.prisma, knee.id)).toBe(true)
    expect(await coach.linkNoteToHealth(app.prisma, knee.id)).toBe(false)
    expect(
      await app.prisma.coachAlert.count({
        where: { userId, kind: 'note_link', sourceNoteId: knee.id },
      }),
    ).toBe(1)
  })

  it('serves the coach and dismisses an alert, scoped to its owner', async () => {
    const served = (await call('GET', '/coach')).body.data
    expect(served.alerts.length).toBeGreaterThan(0)
    const alertId = served.alerts[0].id
    expect((await call('POST', `/coach/alerts/${alertId}/dismiss`, otherToken)).status).toBe(404)
    expect((await call('POST', `/coach/alerts/${alertId}/dismiss`)).status).toBe(200)
    expect(
      (await call('GET', '/coach')).body.data.alerts.map((a: { id: string }) => a.id),
    ).not.toContain(alertId)
    expect((await call('GET', '/coach', otherToken)).body.data).toEqual({
      review: null,
      alerts: [],
    })
  })

  // Mel, 2026-10-12 — the trends the phone raised away from the PC, sent on its return.
  it('keeps the phone’s alerts under their ids — sent twice, kept once; another account can’t take them', async () => {
    const phoneUser = (
      await app.prisma.user.create({ data: { email: `test-coach-p-${randomUUID()}@example.com`, passwordHash: 'x' } })
    ).id
    const send = (sub: string, alerts: object[]) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/coach/alerts/phone',
        headers: { authorization: `Bearer ${app.jwt.sign({ sub, type: 'access' })}` },
        payload: { alerts },
      })
    const id = randomUUID()
    const day = new Date().toISOString().slice(0, 10)
    const alert = { id, kind: 'protein_low', day, title: 'Protéines en berne', body: 'Ajoute 30 g ce soir.' }
    expect((await send(phoneUser, [alert])).json().data).toEqual({ kept: 1 })
    expect(await app.prisma.coachAlert.findUnique({ where: { id } })).toMatchObject({
      userId: phoneUser,
      kind: 'protein_low',
      day,
      dismissedAt: null,
    })
    // Sent again, set aside on the phone meanwhile: still one, now dismissed.
    await send(phoneUser, [{ ...alert, dismissed: true }])
    expect(await app.prisma.coachAlert.count({ where: { userId: phoneUser } })).toBe(1)
    expect((await app.prisma.coachAlert.findUnique({ where: { id } }))?.dismissedAt).not.toBeNull()
    // Not someone else's to take.
    expect((await send(otherId, [{ ...alert, title: 'Pris' }])).json().data).toEqual({ kept: 0 })
    expect((await app.prisma.coachAlert.findUnique({ where: { id } }))?.title).toBe('Protéines en berne')
    // Only the trends the phone can raise.
    expect((await send(phoneUser, [{ ...alert, id: randomUUID(), kind: 'battle' }])).statusCode).toBe(400)
    await app.prisma.coachAlert.deleteMany({ where: scopedTo(phoneUser) })
    await app.prisma.user.delete({ where: { id: phoneUser } })
  })
})
