import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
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

// Epic 25 — La Voie, le Vide: the monthly retreat and the let-go list.
describe('void (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherId: string
  let token: string
  let otherToken: string
  let voidService: typeof import('../../../src/services/void-service.js')
  let crochetId: string
  let sportId: string

  async function call(method: 'GET' | 'POST', url: string, payload?: unknown, t = token) {
    const res = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { authorization: `Bearer ${t}` },
      ...(payload !== undefined && { payload: payload as object }),
    })
    return { status: res.statusCode, body: res.json() }
  }
  const day = (d: string) => new Date(`${d}T00:00:00Z`)

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    voidService = await import('../../../src/services/void-service.js')
    app = buildApp()
    await app.ready()
    userId = (
      await app.prisma.user.create({
        data: { email: `test-void-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    otherId = (
      await app.prisma.user.create({
        data: { email: `test-void-o-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
    const socle = (name: string, minimal: string | null) =>
      app.prisma.habit.create({
        data: {
          userId,
          name,
          icon: 'x',
          colour: '#000000',
          frequency: 'daily',
          socle: true,
          minimal,
          createdAt: day('2026-09-10'),
        },
      })
    crochetId = (await socle('Crochet', '10 min')).id
    sportId = (await socle('Sport', null)).id
    // September: sport 3 days, crochet 2 days; both on 09-20 and 09-21 → 2 full days.
    for (const [habitId, days] of [
      [sportId, ['2026-09-20', '2026-09-21', '2026-09-22']],
      [crochetId, ['2026-09-20', '2026-09-21']],
    ] as const) {
      for (const d of days)
        await app.prisma.habitLog.create({
          data: { habitId, userId, date: day(d), completed: true },
        })
    }
    await app.prisma.examenLog.create({
      data: { userId, date: day('2026-09-21'), noteId: randomUUID() },
    })
    await app.prisma.card.createMany({
      data: [
        {
          userId,
          kind: 'notion',
          title: 'Maille',
          body: 'x',
          habitId: crochetId,
          source: 'Camille',
          createdAt: day('2026-09-15'),
        },
        {
          userId,
          kind: 'notion',
          title: 'Vent',
          body: 'x',
          source: 'Vidéo',
          createdAt: day('2026-09-16'),
        },
        {
          userId,
          kind: 'notion',
          title: 'Août',
          body: 'x',
          source: 'Vieux',
          createdAt: day('2026-08-16'),
        },
      ],
    })
    await app.prisma.battle.create({
      data: {
        userId,
        title: 'Projet portfolio',
        deadline: day('2026-10-31'),
        createdAt: day('2026-09-26'),
        tasks: {
          create: [
            { userId, title: 'A', doneAt: day('2026-09-27') },
            { userId, title: 'B' },
          ],
        },
      },
    })
  })

  afterAll(async () => {
    for (const id of [userId, otherId]) {
      await app.prisma.retreat.deleteMany({ where: scopedTo(id) })
      await app.prisma.pruneKeep.deleteMany({ where: scopedTo(id) })
      await app.prisma.examenLog.deleteMany({ where: scopedTo(id) })
      await app.prisma.habitLog.deleteMany({ where: scopedTo(id) })
      await app.prisma.card.deleteMany({ where: scopedTo(id) })
      await app.prisma.task.deleteMany({ where: scopedTo(id) })
      await app.prisma.battle.deleteMany({ where: scopedTo(id) })
      await app.prisma.habit.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.delete({ where: { id } })
    }
    await app.close()
  })

  it('gathers the month, ring by ring', async () => {
    const stats = await voidService.retreatStats(app.prisma as never, userId, '2026-09')
    expect(stats).toMatchObject({
      month: '2026-09',
      fullDays: 2,
      examens: 1,
      learnings: 1,
      ventLessons: 2,
      schools: ['Camille', 'Vidéo'],
      battles: [{ title: 'Projet portfolio', status: 'active', tasksDone: 1, tasksTotal: 2 }],
    })
    expect(stats.socles).toEqual(
      expect.arrayContaining([
        { name: 'Crochet', done: 2, days: 21 },
        { name: 'Sport', done: 3, days: 21 },
      ]),
    )
    expect(voidService.previousMonth('2026-01-01')).toBe('2025-12')
  })

  it('writes the retreat on the 1st — once — with a template when Gemini is down', async () => {
    generateJson.mockResolvedValueOnce({
      title: 'Le fil',
      earth: 'e',
      water: 'w',
      fire: 'f',
      wind: 'v',
      void: 'Tout se tient.',
      letGo: 'Le crochet forcé',
      intention: 'Un socle par jour',
    })
    const now = new Date('2026-10-01T07:00:00Z')
    expect(await voidService.runMonthlyRetreat(app.prisma as never, now, userId)).toBe('created')
    expect(String(generateJson.mock.calls[0]![0])).toContain('Crochet 2/21 j')
    expect(await voidService.runMonthlyRetreat(app.prisma as never, now, userId)).toBe('exists')
    const retreat = (await call('GET', '/void')).body.data.retreat
    expect(retreat).toMatchObject({
      month: '2026-09',
      title: 'Le fil',
      void: 'Tout se tient.',
      stats: { fullDays: 2 },
    })

    generateJson.mockRejectedValueOnce(new Error('quota'))
    expect(
      await voidService.runMonthlyRetreat(
        app.prisma as never,
        new Date('2026-11-01T08:00:00Z'),
        userId,
      ),
    ).toBe('created')
    const latest = (await call('GET', '/void')).body.data.retreat
    expect(latest.month).toBe('2026-10')
    expect(latest.title).toBe('Retraite de octobre 2026')
    expect(latest.letGo).toContain('Allège')
    expect((await call('GET', '/void', undefined, otherToken)).body.data.retreat).toBeNull()
  })

  it('suggests what to let go, and Mel decides', async () => {
    const stale = await app.prisma.task.create({
      data: { userId, title: 'Ranger le garage', createdAt: new Date('2026-08-01T10:00:00Z') },
    })
    const overdue = await app.prisma.task.create({
      data: { userId, title: 'Payer X', dueDate: day('2026-10-01') },
    })
    const fresh = await app.prisma.task.create({
      data: { userId, title: 'Nouveau', createdAt: new Date('2026-10-20T10:00:00Z') },
    })
    const now = new Date('2026-10-25T10:00:00Z')
    let items = await voidService.pruneItems(app.prisma as never, userId, now)
    // Socles: created 09-10, window 09-25..10-24 → no log → both suggested.
    expect(items.map((i) => [i.type, i.title])).toEqual([
      ['socle', 'Crochet'],
      ['socle', 'Sport'],
      ['task', 'Ranger le garage'],
      ['task', 'Payer X'],
    ])
    expect(items[0]!.reason).toBe('Fait 0 jour sur 30 — ou garde « 10 min »')
    expect(items[3]!.reason).toBe('En retard de 24 jours')
    expect(items.some((i) => i.id === fresh.id)).toBe(false)

    expect(
      (await call('POST', '/void/prune', { type: 'socle', id: sportId, action: 'delete' })).status,
    ).toBe(400)
    expect(
      (
        await call(
          'POST',
          '/void/prune',
          { type: 'task', id: stale.id, action: 'done' },
          otherToken,
        )
      ).status,
    ).toBe(404)
    expect(
      (await call('POST', '/void/prune', { type: 'socle', id: crochetId, action: 'keep' })).status,
    ).toBe(200)
    expect(
      (await call('POST', '/void/prune', { type: 'socle', id: sportId, action: 'archive' })).status,
    ).toBe(200)
    expect(
      (await call('POST', '/void/prune', { type: 'task', id: stale.id, action: 'done' })).status,
    ).toBe(200)
    expect(
      (await call('POST', '/void/prune', { type: 'task', id: overdue.id, action: 'delete' }))
        .status,
    ).toBe(200)
    items = await voidService.pruneItems(app.prisma as never, userId, now)
    expect(items).toEqual([])
    expect((await app.prisma.habit.findUniqueOrThrow({ where: { id: sportId } })).archived).toBe(
      true,
    )
    expect(await app.prisma.task.findUnique({ where: { id: overdue.id } })).toBeNull()
    // "Garder" lasts 60 days.
    expect(
      (
        await voidService.pruneItems(app.prisma as never, userId, new Date('2099-01-01T10:00:00Z'))
      ).map((i) => i.title),
    ).toEqual(['Crochet', 'Nouveau']) // the battle's open step is never suggested
  })
})
