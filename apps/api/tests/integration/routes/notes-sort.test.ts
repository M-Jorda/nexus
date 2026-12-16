import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

vi.mock('../../../src/services/ai/llm-chat-service.js', () => ({ generateJson: vi.fn(), generateChatCompletion: vi.fn() }))

// Mel, 2026-10-06 — the AI on demand from the notes. The queue is mocked:
// no job reaches Redis, no model is called.
describe('« Traiter maintenant » and « Retraiter avec l’IA » (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherId: string
  let token: string
  let sortAdd: ReturnType<typeof vi.fn>

  const post = async (url: string) => {
    const res = await app.inject({ method: 'POST', url: `/api/v1${url}`, headers: { authorization: `Bearer ${token}` } })
    return { status: res.statusCode, body: res.json() }
  }
  const queued = () => sortAdd.mock.calls.map((call) => (call[1] as { noteId: string }).noteId)

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    const { sortQueue } = await import('../../../src/workers/queue-registry.js')
    sortAdd = vi.spyOn(sortQueue, 'add').mockResolvedValue({} as never) as unknown as ReturnType<typeof vi.fn>
    app = buildApp()
    await app.ready()
    userId = (await app.prisma.user.create({ data: { email: `test-sortnow-${randomUUID()}@example.com`, passwordHash: 'x' } })).id
    otherId = (await app.prisma.user.create({ data: { email: `test-sortnow-${randomUUID()}@example.com`, passwordHash: 'x' } })).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
  })

  afterAll(async () => {
    for (const id of [userId, otherId]) {
      await app.prisma.aiAction.deleteMany({ where: scopedTo(id) })
      await app.prisma.task.deleteMany({ where: scopedTo(id) })
      await app.prisma.note.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.deleteMany({ where: { id } })
    }
    vi.restoreAllMocks()
    await app.close()
  })

  it('queues every note of Mel’s still waiting — not the sorted, the untranscribed or another user’s', async () => {
    const waiting = await app.prisma.note.create({ data: { userId, content: 'Dîner vendredi chez Alex' } })
    await app.prisma.note.create({ data: { userId, content: 'Déjà triée', sortedAt: new Date() } })
    await app.prisma.note.create({ data: { userId, content: '', pendingTranscription: true } })
    await app.prisma.note.create({ data: { userId: otherId, content: 'Pas à Mel' } })
    sortAdd.mockClear()

    const res = await post('/notes/sort-pending')
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ queued: 1 })
    expect(queued()).toEqual([waiting.id])
  })

  it('undoes what the AI drew from a note, then sorts it again', async () => {
    const note = await app.prisma.note.create({
      data: { userId, content: 'Ajoute au calendrier le Festival Tech', sortedAt: new Date() },
    })
    const task = await app.prisma.task.create({ data: { userId, title: 'Participer au Festival Tech', origin: 'ai', sourceNoteId: note.id } })
    await app.prisma.aiAction.create({
      data: { userId, sourceNoteId: note.id, action: 'create', entityType: 'task', entityId: task.id, summary: 'Tâche : Participer au Festival Tech' },
    })
    sortAdd.mockClear()

    const res = await post(`/notes/${note.id}/resort`)
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ undone: 1, queued: 1 })
    expect(await app.prisma.task.count({ where: { id: task.id } })).toBe(0)
    expect((await app.prisma.note.findUniqueOrThrow({ where: { id: note.id } })).sortedAt).toBeNull()
    expect(queued()).toEqual([note.id])
  })

  it('refuses another user’s note', async () => {
    const theirs = await app.prisma.note.create({ data: { userId: otherId, content: 'Pas à Mel', sortedAt: new Date() } })
    expect((await post(`/notes/${theirs.id}/resort`)).status).toBe(404)
  })
})
