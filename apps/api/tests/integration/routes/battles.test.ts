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

// Epic 23 — La Voie, le Feu: battles, their steps, pace and the coach's word.
describe('battles (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherId: string
  let token: string
  let otherToken: string
  let battles: typeof import('../../../src/services/battle-service.js')
  let battleId: string

  async function call(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT',
    url: string,
    payload?: unknown,
    t = token,
  ) {
    const res = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { authorization: `Bearer ${t}` },
      ...(payload !== undefined && { payload: payload as object }),
    })
    return { status: res.statusCode, body: res.json() }
  }

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    battles = await import('../../../src/services/battle-service.js')
    app = buildApp()
    await app.ready()
    userId = (
      await app.prisma.user.create({
        data: { email: `test-battle-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    otherId = (
      await app.prisma.user.create({
        data: { email: `test-battle-o-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
  })

  afterAll(async () => {
    for (const id of [userId, otherId]) {
      await app.prisma.coachAlert.deleteMany({ where: scopedTo(id) })
      await app.prisma.aiAction.deleteMany({ where: scopedTo(id) })
      await app.prisma.task.deleteMany({ where: scopedTo(id) })
      await app.prisma.battle.deleteMany({ where: scopedTo(id) })
      await app.prisma.note.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.delete({ where: { id } })
    }
    await app.close()
  })

  it('opens one battle at a time, with its first steps', async () => {
    expect((await call('GET', '/battles/active')).body.data).toBeNull()
    const res = await call('POST', '/battles', {
      title: 'Finir le portfolio',
      deadline: '2026-10-31',
      steps: ['Lire le sujet', 'Parser'],
    })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({
      title: 'Finir le portfolio',
      status: 'active',
      tasksTotal: 2,
      tasksDone: 0,
    })
    battleId = res.body.data.id
    // Mel, 2026-10-10 — Cap: several projects at once.
    const other = await call('POST', '/battles', { title: 'Autre', deadline: '2026-11-30' })
    expect(other.status).toBe(200)
    await app.prisma.battle.delete({ where: { id: other.body.data.id } })
    expect((await call('POST', '/battles', { title: 'x', deadline: '31/10' })).status).toBe(400)
  })

  it('takes steps from /tasks, never into someone else’s battle', async () => {
    const step = await call('POST', '/tasks', { title: 'Exécution', battleId })
    expect(step.body.data.battleId).toBe(battleId)
    expect((await call('POST', '/tasks', { title: 'x', battleId }, otherToken)).status).toBe(404)
    // An edit without battleId keeps the link.
    const edited = await call('PUT', `/tasks/${step.body.data.id}`, {
      title: 'Exécution des commandes',
      done: true,
    })
    expect(edited.body.data.battleId).toBe(battleId)
    const active = (await call('GET', '/battles/active')).body.data
    expect(active).toMatchObject({ tasksTotal: 3, tasksDone: 1 })
    expect(active.tasks.at(-1).done).toBe(true) // open steps first
    expect((await call('GET', '/battles/active', undefined, otherToken)).body.data).toBeNull()
  })

  it('measures the pace against the time gone', async () => {
    await app.prisma.battle.update({
      where: { id: battleId },
      data: { createdAt: new Date('2026-10-01T08:00:00Z') },
    })
    const at = (day: string) => battles.getActive(app, userId, new Date(`${day}T10:00:00Z`))
    // 1/3 done: ahead early, on track mid-way, behind late.
    expect((await at('2026-10-02'))!.pace).toBe('ahead')
    expect((await at('2026-10-11'))!.pace).toBe('on_track')
    const late = (await at('2026-10-24'))!
    expect(late.pace).toBe('behind')
    expect(late.daysLeft).toBe(7)
  })

  it('the coach presses on at the milestones and when behind — once a day', async () => {
    const at = (day: string) =>
      battles.checkBattle(app.prisma as never, new Date(`${day}T10:05:00Z`), userId)
    expect(await at('2026-10-24')).toBe(true) // J-7
    expect(await at('2026-10-24')).toBe(false) // already said today
    const alert = await app.prisma.coachAlert.findFirstOrThrow({
      where: { userId, kind: 'battle' },
    })
    expect(alert.title).toBe('J-7 : Finir le portfolio')
    expect(alert.body).toContain('1/3 étapes')
    expect(alert.body).toContain('Prochaine étape : Lire le sujet')
    expect(await at('2026-10-25')).toBe(false) // behind, but J-7 was yesterday: 5-day quiet
    expect(await at('2026-10-30')).toBe(true) // J-1
    expect(await at('2026-11-01')).toBe(true) // overdue
    expect(await at('2026-11-02')).toBe(false) // overdue said once
    expect(await app.prisma.coachAlert.count({ where: { userId, kind: 'battle' } })).toBe(3)
    const coach = await call('GET', '/coach')
    expect(coach.body.data.alerts.some((a: { kind: string }) => a.kind === 'battle')).toBe(true)
  })

  it('a dictated task that serves the battle joins it', async () => {
    const note = await app.prisma.note.create({
      data: { userId, content: 'Demain je fais les redirections du minishell', tags: [] },
    })
    generateJson.mockResolvedValueOnce({
      tasks: [
        { title: 'Faire les redirections', dueDate: null, dueTime: null, battle: 'finir le portfolio' },
        { title: 'Acheter du pain', dueDate: null, dueTime: null, battle: null },
      ],
      personFacts: [],
      birthdays: [],
      places: [],
      cards: [],
      applications: [],
      recipes: [],
    })
    const { sortNote } = await import('../../../src/services/sort-service.js')
    expect(await sortNote(app.prisma as never, note.id)).toBe('sorted')
    expect(String(generateJson.mock.calls.at(-1)![0])).toContain(
      "Projets en cours de l'utilisateur : « Finir le portfolio »",
    )
    const tasks = await app.prisma.task.findMany({
      where: { sourceNoteId: note.id },
      orderBy: { title: 'asc' },
    })
    expect(tasks.map((t) => [t.title, t.battleId])).toEqual([
      ['Acheter du pain', null],
      ['Faire les redirections', battleId],
    ])
  })

  it('moves the deadline, then ends in victory', async () => {
    expect(
      (await call('PATCH', `/battles/${battleId}`, { deadline: '2026-11-15' })).body.data.deadline,
    ).toBe('2026-11-15')
    expect(
      (await call('PATCH', `/battles/${battleId}`, { deadline: '2026-11-20' }, otherToken)).status,
    ).toBe(404)
    const won = await call('POST', `/battles/${battleId}/finish`, { status: 'won' })
    expect(won.body.data).toMatchObject({ status: 'won', pace: null })
    expect(won.body.data.finishedAt).not.toBeNull()
    expect((await call('POST', `/battles/${battleId}/finish`, { status: 'won' })).status).toBe(409)
    expect((await call('GET', '/battles/active')).body.data).toBeNull()
    expect((await call('GET', '/battles')).body.data).toHaveLength(1)
  })
})
