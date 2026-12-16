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

// Epic 24 — La Voie, le Vent: notions and the school they came from.
describe('vent (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let token: string
  let camilleId: string

  async function call(method: 'GET' | 'PUT', url: string, payload?: unknown) {
    const res = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { authorization: `Bearer ${token}` },
      ...(payload !== undefined && { payload: payload as object }),
    })
    return { status: res.statusCode, body: res.json() }
  }

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
    userId = (
      await app.prisma.user.create({
        data: { email: `test-vent-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    camilleId = (await app.prisma.person.create({ data: { userId, name: 'Camille' } })).id
  })

  afterAll(async () => {
    await app.prisma.aiAction.deleteMany({ where: scopedTo(userId) })
    await app.prisma.card.deleteMany({ where: scopedTo(userId) })
    await app.prisma.note.deleteMany({ where: scopedTo(userId) })
    await app.prisma.person.deleteMany({ where: scopedTo(userId) })
    await app.prisma.user.delete({ where: { id: userId } })
    await app.close()
  })

  it('the sort keeps the school of a notion, and links a known person', async () => {
    const note = await app.prisma.note.create({
      data: {
        userId,
        content: 'Camille m’a appris le point mousse, et la vidéo sur Musashi parle du Vent',
        tags: [],
      },
    })
    generateJson.mockResolvedValueOnce({
      tasks: [],
      personFacts: [],
      birthdays: [],
      places: [],
      cards: [
        { kind: 'notion', title: 'Point mousse', body: 'Tout à l’endroit.', source: 'camille' },
        {
          kind: 'notion',
          title: 'Le Vent',
          body: 'Connaître les autres écoles.',
          source: 'Vidéo sur Musashi',
        },
        { kind: 'notion', title: 'Sans source', body: 'x', source: null },
      ],
      applications: [],
      recipes: [],
    })
    const { sortNote } = await import('../../../src/services/sort-service.js')
    expect(await sortNote(app.prisma as never, note.id)).toBe('sorted')
    const cards = await app.prisma.card.findMany({
      where: { sourceNoteId: note.id },
      orderBy: { title: 'asc' },
    })
    expect(cards.map((c) => [c.title, c.source, c.personId])).toEqual([
      ['Le Vent', 'Vidéo sur Musashi', null],
      ['Point mousse', 'camille', camilleId],
      ['Sans source', null, null],
    ])
  })

  it('gathers the notions by school, and shows a person what they taught', async () => {
    await app.prisma.card.create({
      data: {
        userId,
        kind: 'notion',
        title: 'Maille serrée',
        body: 'x',
        source: 'Camille',
        personId: camilleId,
      },
    })
    const vent = (await call('GET', '/practice/vent')).body.data
    expect(vent.weekCount).toBe(3)
    expect(vent.schools[0]).toMatchObject({
      name: expect.stringMatching(/camille/i),
      personId: camilleId,
      count: 2,
    })
    expect(vent.schools).toHaveLength(2)
    expect(vent.recent).toHaveLength(3)
    expect((await call('GET', `/cards?personId=${camilleId}`)).body.data).toHaveLength(2)
  })

  it('editing a card keeps its school unless one is sent', async () => {
    const card = await app.prisma.card.findFirstOrThrow({ where: { userId, title: 'Le Vent' } })
    const kept = await call('PUT', `/cards/${card.id}`, {
      kind: 'notion',
      title: 'Le Vent',
      body: 'Réécrit',
    })
    expect(kept.body.data).toMatchObject({ body: 'Réécrit', source: 'Vidéo sur Musashi' })
    const changed = await call('PUT', `/cards/${card.id}`, {
      kind: 'notion',
      title: 'Le Vent',
      body: 'x',
      source: 'Gorin no sho',
    })
    expect(changed.body.data.source).toBe('Gorin no sho')
  })

  it('the Sunday review hears of it', async () => {
    const { ventLine } = await import('../../../src/services/vent-service.js')
    const line = await ventLine(app.prisma as never, userId, new Date(Date.now() - 86_400_000))
    expect(line).toContain('3 enseignement(s)')
    expect(line).toContain('Gorin no sho')
  })
})
