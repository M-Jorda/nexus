import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

// Mel, 2026-09-25 — which notes the hourly catch-up queues again.
describe('catch-up selection (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let findCatchUp: typeof import('../../../src/services/catch-up-service.js').findCatchUp

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    ;({ findCatchUp } = await import('../../../src/services/catch-up-service.js'))
    app = buildApp()
    await app.ready()
    userId = (
      await app.prisma.user.create({
        data: { email: `test-catchup-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
  })

  afterAll(async () => {
    await app.prisma.note.deleteMany({ where: scopedTo(userId) })
    await app.prisma.dream.deleteMany({ where: scopedTo(userId) })
    await app.prisma.user.delete({ where: { id: userId } })
    await app.close()
  })

  it('picks unsorted and unembedded work old enough to have settled — and nothing else', async () => {
    const now = new Date('2026-10-02T12:00:00Z')
    const hourAgo = new Date('2026-10-02T11:00:00Z')
    const note = (data: object) =>
      app.prisma.note.create({ data: { userId, content: 'x', ...data } })

    const stuck = await note({ createdAt: hourAgo, embedding: [] })
    const sorted = await note({ createdAt: hourAgo, sortedAt: hourAgo, embedding: [0.1] })
    const recent = await note({ createdAt: new Date('2026-10-02T11:55:00Z') })
    const pending = await note({ createdAt: hourAgo, pendingTranscription: true })
    const beforeTheSort = await note({
      createdAt: new Date('2026-09-20T10:00:00Z'),
      embedding: [0.2],
    })
    const dream = await app.prisma.dream.create({
      data: { userId, narrative: 'rêve', createdAt: hourAgo },
    })

    const result = await findCatchUp(app.prisma, now)
    const mine = (ids: string[]) =>
      ids.filter((id) => [stuck, sorted, recent, pending, beforeTheSort].some((n) => n.id === id))

    expect(mine(result.sortNoteIds)).toEqual([stuck.id])
    expect(mine(result.embedNoteIds)).toEqual([stuck.id])
    expect(result.embedDreamIds).toContain(dream.id)
  })
})
