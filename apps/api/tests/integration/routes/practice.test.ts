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

const sorted = (cards: unknown[]) => ({
  tasks: [],
  personFacts: [],
  birthdays: [],
  places: [],
  cards,
  applications: [],
  recipes: [],
})

// Epic 21 — La Voie, la Terre: socles, auto rules, streaks, examen.
describe('practice (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let token: string
  let otherToken: string
  let otherId: string
  let practice: typeof import('../../../src/services/practice-service.js')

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
  const NOW = new Date('2026-09-26T18:00:00Z') // 20:00 Paris

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    practice = await import('../../../src/services/practice-service.js')
    app = buildApp()
    await app.ready()
    userId = (
      await app.prisma.user.create({
        data: {
          email: `test-practice-${randomUUID()}@example.com`,
          passwordHash: 'x',
          personalInfo: { stepsGoal: 8000 },
        },
      })
    ).id
    otherId = (
      await app.prisma.user.create({
        data: { email: `test-practice-o-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
  })

  afterAll(async () => {
    for (const id of [userId, otherId]) {
      await app.prisma.examenLog.deleteMany({ where: scopedTo(id) })
      await app.prisma.pendingLearning.deleteMany({ where: scopedTo(id) })
      await app.prisma.aiAction.deleteMany({ where: scopedTo(id) })
      await app.prisma.card.deleteMany({ where: scopedTo(id) })
      await app.prisma.habitLog.deleteMany({ where: scopedTo(id) })
      await app.prisma.habit.deleteMany({ where: scopedTo(id) })
      await app.prisma.workoutLog.deleteMany({ where: scopedTo(id) })
      await app.prisma.exercise.deleteMany({ where: scopedTo(id) })
      await app.prisma.dailyActivity.deleteMany({ where: scopedTo(id) })
      await app.prisma.task.deleteMany({ where: scopedTo(id) })
      await app.prisma.note.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.delete({ where: { id } })
    }
    await app.close()
  })

  it('sets the socles up once (existing names skipped)', async () => {
    const socles = [
      { name: 'Marcher 10 000 pas', icon: '🚶', autoRule: 'steps' },
      { name: 'Sport', icon: '🏋️', autoRule: 'workout' },
      { name: 'Faire du crochet', icon: '🧶', autoRule: null },
    ]
    expect((await call('POST', '/practice/setup', { socles })).body.data.created).toBe(3)
    expect((await call('POST', '/practice/setup', { socles })).body.data.created).toBe(0)
    expect(
      (
        await call('POST', '/practice/setup', {
          socles: [{ name: 'x', icon: '1', autoRule: 'bad' }],
        })
      ).status,
    ).toBe(400)
  })

  it('checks the steps and workout socles by themselves, with progress and a principle', async () => {
    let today = await practice.today(app, userId, NOW)
    expect(today.date).toBe('2026-09-26')
    expect(today.socles.map((s) => s.done)).toEqual([false, false, false])
    expect(today.socles[0]!.progress).toEqual({ value: 0, goal: 8000 })
    expect(today.principle.number).toBeGreaterThanOrEqual(1)
    expect(today.principle.question.length).toBeGreaterThan(5)

    await app.prisma.dailyActivity.create({
      data: { userId, date: day('2026-09-26'), steps: 9123 },
    })
    const exercise = await app.prisma.exercise.create({
      data: {
        userId,
        name: 'Squat',
        nameKey: `squat-${randomUUID()}`,
        trackingType: 'WEIGHT_REPS',
      },
    })
    await app.prisma.workoutLog.create({
      data: {
        userId,
        date: day('2026-09-26'),
        name: 'Jambes',
        exercises: {
          create: [
            {
              exerciseId: exercise.id,
              position: 0,
              sets: { create: [{ position: 0, reps: 5, completedAt: NOW }] },
            },
          ],
        },
      },
    })
    today = await practice.today(app, userId, NOW)
    expect(today.socles.map((s) => s.done)).toEqual([true, true, false])
    expect(today.socles[0]!.progress).toEqual({ value: 9123, goal: 8000 })
    expect(today.socles[0]!.streak).toBe(1)
    expect(today.fullDaysStreak).toBe(0)
  })

  it('counts full days back from today (or yesterday while today is open)', async () => {
    const habits = await app.prisma.habit.findMany({ where: { userId, socle: true } })
    for (const d of ['2026-09-24', '2026-09-25']) {
      for (const h of habits) {
        await app.prisma.habitLog.create({
          data: { habitId: h.id, userId, date: day(d), completed: true },
        })
      }
    }
    expect((await practice.today(app, userId, NOW)).fullDaysStreak).toBe(2)
    const crochet = habits.find((h) => h.autoRule === null)!
    await app.prisma.habitLog.create({
      data: { habitId: crochet.id, userId, date: day('2026-09-26'), completed: true },
    })
    const today = await practice.today(app, userId, NOW)
    expect(today.fullDaysStreak).toBe(3)
    expect(today.socles.find((s) => s.habitId === crochet.id)!.streak).toBe(3)

    const stats = await practice.weekStats(app.prisma as never, userId, '2026-09-21', '2026-09-27')
    expect(stats).toEqual({ socles: 3, fullDays: 3, examens: 0 })
  })

  it('records the evening examen on an owned note only', async () => {
    const note = await app.prisma.note.create({ data: { userId, content: 'Examen', tags: [] } })
    const foreign = await call('POST', '/practice/examen', { noteId: note.id }, otherToken)
    expect(foreign.status).toBe(404)
    expect((await call('POST', '/practice/examen', { noteId: note.id })).status).toBe(200)
    expect((await call('POST', '/practice/examen', { noteId: note.id })).status).toBe(200)
    const res = await call('GET', '/practice/today')
    expect(res.status).toBe(200)
    expect(res.body.data.examenDone).toBe(true)
    expect(res.body.data.socles).toHaveLength(3)
  })

  it("turns the examen note's tasks for the next day into its plan (Mel, 2026-10-10)", async () => {
    const { addDays, livedParisDate } = await import('../../../src/lib/day-keys.js')
    const tomorrow = addDays(livedParisDate(new Date()), 1)
    const note = await app.prisma.note.create({ data: { userId, content: 'Demain : courses', tags: [] } })
    const task = (title: string, due: string, origin = 'ai') =>
      app.prisma.task.create({
        data: { userId, title, dueDate: day(due), origin, sourceNoteId: note.id },
        select: { id: true },
      })
    const plan = await task('Faire les courses', tomorrow)
    const later = await task('Appeler le garage', addDays(tomorrow, 3))
    const mine = await task('Écrit à la main', tomorrow, 'user')

    expect((await call('POST', '/practice/examen', { noteId: note.id })).status).toBe(200)
    const origin = async (id: string) =>
      (await app.prisma.task.findUniqueOrThrow({ where: { id }, select: { origin: true } })).origin
    expect(await origin(plan.id)).toBe('plan')
    expect(await origin(later.id)).toBe('ai')
    expect(await origin(mine.id)).toBe('user')

    // The note sorted after the examen arrived: the sort does it too.
    const { planFromExamen } = await import('../../../src/lib/examen-plan.js')
    const after = await task('Ranger', tomorrow)
    expect(await planFromExamen(app.prisma, userId, note.id)).toBe(1)
    expect(await origin(after.id)).toBe('plan')
  })

  it("files the examen's note under « Pour l'app », Mel's own choice kept (Mel, 2026-10-10)", async () => {
    const answer = await app.prisma.note.create({
      data: { userId, content: 'Réponse', tags: [], importance: 'normal', importanceBy: 'ai' },
    })
    expect((await call('POST', '/practice/examen', { noteId: answer.id })).status).toBe(200)
    const kept = await app.prisma.note.create({
      data: { userId, content: 'Gardée', tags: [], importance: 'high', importanceBy: 'mel' },
    })
    expect((await call('POST', '/practice/examen', { noteId: kept.id })).status).toBe(200)
    const read = (id: string) =>
      app.prisma.note.findUniqueOrThrow({ where: { id }, select: { importance: true, importanceBy: true } })
    expect(await read(answer.id)).toEqual({ importance: 'app', importanceBy: 'mel' })
    expect(await read(kept.id)).toEqual({ importance: 'high', importanceBy: 'mel' })
  })

  it('a foreign user sees no socles', async () => {
    const res = await call('GET', '/practice/today', undefined, otherToken)
    expect(res.body.data.socles).toEqual([])
    expect(res.body.data.fullDaysStreak).toBe(0)
  })

  // ── Epic 22 — Eau ──

  it('takes a minimal version for an existing socle and offers it after two missed days', async () => {
    await call('POST', '/practice/setup', {
      socles: [{ name: 'Faire du crochet', icon: '🧶', autoRule: null, minimal: '10 rangs' }],
    })
    const crochet = await app.prisma.habit.findFirstOrThrow({
      where: { userId, name: 'Faire du crochet' },
    })
    // Created long ago; done on the 26th only → on the 29th, 27 and 28 are missed.
    await app.prisma.habit.update({
      where: { id: crochet.id },
      data: { createdAt: new Date('2026-09-01T10:00:00Z') },
    })
    let socle = (await practice.today(app, userId, new Date('2026-09-29T10:00:00Z'))).socles.find(
      (s) => s.habitId === crochet.id,
    )!
    expect(socle.minimal).toBe('10 rangs')
    expect(socle.struggling).toBe(true)
    socle = (await practice.today(app, userId, new Date('2026-09-27T10:00:00Z'))).socles.find(
      (s) => s.habitId === crochet.id,
    )!
    expect(socle.struggling).toBe(false)
  })

  it('files a learning under its socle — now if sorted, at the sort otherwise, never lost', async () => {
    const chess = (
      await call('POST', '/practice/setup', {
        socles: [{ name: 'Apprendre des notions d’échecs', icon: '♟️', autoRule: null }],
      })
    ).status
    expect(chess).toBe(200)
    const habit = await app.prisma.habit.findFirstOrThrow({
      where: { userId, name: 'Apprendre des notions d’échecs' },
    })

    // Already sorted, with a notion from the sort → linked.
    const a = await app.prisma.note.create({
      data: { userId, content: 'La fourchette', tags: [], sortedAt: new Date() },
    })
    await app.prisma.card.create({
      data: { userId, kind: 'notion', title: 'Fourchette', body: 'x', sourceNoteId: a.id },
    })
    expect(
      (await call('POST', '/practice/learning', { habitId: habit.id, noteId: a.id })).body.data,
    ).toEqual({
      linked: 1,
      pending: false,
    })

    // Sorted without a notion → the note becomes one.
    const b = await app.prisma.note.create({
      data: {
        userId,
        content: 'Le roque se fait avant de bouger le roi. Très utile.',
        tags: [],
        sortedAt: new Date(),
      },
    })
    await call('POST', '/practice/learning', { habitId: habit.id, noteId: b.id })
    const fromB = await app.prisma.card.findFirstOrThrow({ where: { sourceNoteId: b.id } })
    expect(fromB).toMatchObject({
      habitId: habit.id,
      title: 'Le roque se fait avant de bouger le roi.',
    })

    // Not sorted yet → pending, consumed by the sort.
    const c = await app.prisma.note.create({
      data: { userId, content: 'Clouage du cavalier', tags: [] },
    })
    expect(
      (await call('POST', '/practice/learning', { habitId: habit.id, noteId: c.id })).body.data
        .pending,
    ).toBe(true)
    const { sortNote } = await import('../../../src/services/sort-service.js')
    generateJson.mockResolvedValueOnce(
      sorted([{ kind: 'notion', title: 'Clouage', body: 'Le cavalier cloué.' }]),
    )
    expect(await sortNote(app.prisma as never, c.id)).toBe('sorted')
    expect(
      (await app.prisma.card.findFirstOrThrow({ where: { sourceNoteId: c.id } })).habitId,
    ).toBe(habit.id)
    expect(await app.prisma.pendingLearning.findUnique({ where: { noteId: c.id } })).toBeNull()

    // Any dictation: the sort names the socle itself.
    const d = await app.prisma.note.create({
      data: { userId, content: 'Appris la défense sicilienne', tags: [] },
    })
    generateJson.mockResolvedValueOnce(
      sorted([
        {
          kind: 'notion',
          title: 'Sicilienne',
          body: '1.e4 c5',
          socle: 'apprendre des notions d’échecs',
        },
      ]),
    )
    await sortNote(app.prisma as never, d.id)
    expect(
      (await app.prisma.card.findFirstOrThrow({ where: { sourceNoteId: d.id } })).habitId,
    ).toBe(habit.id)
    expect(String(generateJson.mock.calls.at(-1)![0])).toContain("Socles de l'utilisateur")

    const today = await practice.today(app, userId, NOW)
    expect(today.socles.find((s) => s.habitId === habit.id)!.learnings).toBe(4)
    const list = await call('GET', `/cards?habitId=${habit.id}`)
    expect(list.body.data).toHaveLength(4)

    const foreign = await call(
      'POST',
      '/practice/learning',
      { habitId: habit.id, noteId: a.id },
      otherToken,
    )
    expect(foreign.status).toBe(404)
  })
})
