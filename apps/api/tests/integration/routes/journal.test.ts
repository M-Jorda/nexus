import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

const generateJson = vi.fn()
vi.mock('../../../src/services/ai/llm-chat-service.js', () => ({ generateJson, generateChatCompletion: vi.fn() }))

// Mel, 2026-10-06 — the journal: a page a day through the sync, and its AI
// (Claude on the PC only — mocked here, no model is called).
describe('the journal (integration, real Postgres)', () => {
  let app: FastifyInstance
  const userIds: string[] = []

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
  })

  afterAll(async () => {
    await app.prisma.syncOperation.deleteMany({ where: { userId: { in: userIds } } })
    await app.prisma.user.deleteMany({ where: { id: { in: userIds } } })
    await app.close()
  })

  async function newUser() {
    const user = await app.prisma.user.create({
      data: { email: `test-journal-${randomUUID()}@example.com`, passwordHash: 'unused' },
    })
    userIds.push(user.id)
    return { id: user.id, headers: { authorization: `Bearer ${app.jwt.sign({ sub: user.id, type: 'access' })}` } }
  }

  let clock = Date.parse('2026-10-06T10:00:00.000Z')
  const op = (entityId: string, payload: Record<string, unknown>) => {
    clock += 1000
    return {
      idempotencyKey: randomUUID(),
      operationType: 'create',
      entityType: 'journal_entry',
      entityId,
      payload,
      clientTimestamp: new Date(clock).toISOString(),
    }
  }
  const call = async (headers: object, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) => {
    const res = await app.inject({ method, url: `/api/v1${url}`, headers, ...(payload && { payload }) })
    return { status: res.statusCode, body: res.json() }
  }

  it('Mel, 2026-10-12: the day planned at the examen apart, with its hours, done or not', async () => {
    const { id } = await newUser()
    const day = new Date('2026-10-11T00:00:00.000Z')
    await app.prisma.task.createMany({
      data: [
        { userId: id, title: 'Sport', dueDate: day, dueTime: '10:00', origin: 'plan', doneAt: new Date() },
        { userId: id, title: 'Machine à laver', dueDate: day, origin: 'missed' },
        { userId: id, title: 'Payer le loyer', dueDate: day, origin: 'user' },
      ],
    })
    const { dayContext } = await import('../../../src/services/journal-service.js')
    const context = await dayContext(app.prisma as never, id, '2026-10-11')
    expect(context).toContain('Prévu la veille au soir : 10:00 Sport (fait) ; Machine à laver (pas fait).')
    expect(context).toContain('Prévu : Payer le loyer (pas fait).')
  })

  it('a page a day goes through the sync and comes back; a second one for the same day replaces it', async () => {
    const { id, headers } = await newUser()
    const first = randomUUID()
    const answers = [{ question: "Qu'attends-tu de cette semaine ?", answer: 'Du calme.' }]
    let res = await call(headers, 'POST', '/sync', {
      operations: [op(first, { date: '2026-10-05', mood: 4, answers, content: 'Belle journée.' })],
    })
    expect(res.body.data.results[0].success).toBe(true)
    const second = randomUUID()
    res = await call(headers, 'POST', '/sync', { operations: [op(second, { date: '2026-10-05', mood: 2 })] })
    expect(res.body.data.results[0].success).toBe(true)
    expect(await app.prisma.journalEntry.count({ where: { userId: id } })).toBe(1)

    const third = randomUUID()
    await call(headers, 'POST', '/sync', {
      operations: [op(third, { date: '2026-10-06', mood: 4, answers, content: 'Belle journée.' })],
    })
    const snapshot = await call(headers, 'GET', '/sync/snapshot?tables=journal_entry')
    expect(snapshot.status).toBe(200)
    expect(snapshot.body.data.journal_entry).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: second, date: '2026-10-05', mood: 2, answers: null, content: '' }),
        expect.objectContaining({ id: third, date: '2026-10-06', mood: 4, answers, content: 'Belle journée.' }),
      ]),
    )

    const [bad] = (await call(headers, 'POST', '/sync', { operations: [op(randomUUID(), { date: '2026-10-07', mood: 9 })] }))
      .body.data.results
    expect(bad).toMatchObject({ success: false, error: 'VALIDATION_ERROR' })
  })

  it('tonight’s questions come from the theme and the day — Claude first, Gemini when it can’t (Mel, 2026-10-12)', async () => {
    const { id, headers } = await newUser()
    await app.prisma.event.create({ data: { userId: id, title: 'Dîner au Bistrot', date: new Date('2026-10-09T00:00:00Z') } })
    await app.prisma.task.create({ data: { userId: id, title: 'Préparer le CV', dueDate: new Date('2026-10-09T00:00:00Z') } })
    generateJson.mockReset()
    generateJson.mockResolvedValueOnce({ questions: ['Le dîner au Bistrot : comment c’était ?', 'Q2', 'Q3', 'Q4'] })

    const res = await call(headers, 'POST', '/journal/prompts', { date: '2026-10-09' })
    expect(res.status).toBe(200)
    // No page before: the first day of the introduction.
    expect(res.body.data).toEqual({
      theme: 'Présentation — ton histoire',
      intro: true,
      questions: ['Le dîner au Bistrot : comment c’était ?', 'Q2', 'Q3'],
    })
    const [prompt, , , options] = generateJson.mock.calls[0] as [string, string, object, Record<string, unknown>]
    expect(prompt).toContain('Agenda : Dîner au Bistrot')
    expect(prompt).toContain('Préparer le CV (pas fait)')
    expect(options).toMatchObject({ claude: 'sonnet' })
    expect(options.claudeOnly).toBeUndefined()
  })

  it('the Sunday summary is kept; the profile is Mel’s to read and correct', async () => {
    const { headers } = await newUser()
    generateJson.mockReset()
    generateJson.mockResolvedValueOnce({
      mood: 'Une semaine plutôt sereine.',
      themes: ['Le travail, 4 soirs sur 7'],
      highlights: ['Le dîner au Bistrot'],
      plans: '12 prévues, 9 faites, 3 en plus.',
      remark: 'Tes meilleurs soirs suivent une séance.',
      next: 'Garde deux soirs sans écran.',
    })
    // The profile refresh that follows, in the background.
    generateJson.mockResolvedValueOnce({ content: 'Qui tu es : …' })

    const week = await call(headers, 'POST', '/journal/weeks', { weekStart: '2026-09-28' })
    expect(week.status).toBe(200)
    expect(week.body.data.summary).toMatchObject({ mood: 'Une semaine plutôt sereine.', themes: ['Le travail, 4 soirs sur 7'] })
    const weeks = await call(headers, 'GET', '/journal/weeks')
    expect(weeks.body.data).toEqual([expect.objectContaining({ weekStart: '2026-09-28' })])

    const put = await call(headers, 'PUT', '/journal/profile', { content: 'Corrigé par Mel.' })
    expect(put.status).toBe(200)
    expect((await call(headers, 'GET', '/journal/profile')).body.data.content).toBe('Corrigé par Mel.')
  })
})
