import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

const TEST_EMAIL = `test-notes-${randomUUID()}@example.com`
const OTHER_EMAIL = `test-notes-other-${randomUUID()}@example.com`
const TEST_PASSWORD = 'correct-horse-battery-staple'

describe('notes routes (integration, real Postgres + Redis)', () => {
  let app: FastifyInstance
  let userId: string
  let otherUserId: string
  let accessToken: string
  let otherAccessToken: string

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    const { hashPassword } = await import('../../../src/lib/password.js')

    app = buildApp()
    await app.ready()

    const passwordHash = await hashPassword(TEST_PASSWORD)
    const user = await app.prisma.user.create({ data: { email: TEST_EMAIL, passwordHash } })
    userId = user.id
    const otherUser = await app.prisma.user.create({ data: { email: OTHER_EMAIL, passwordHash } })
    otherUserId = otherUser.id

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: TEST_EMAIL, password: TEST_PASSWORD },
    })
    accessToken = loginRes.json().data.accessToken

    const otherLoginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: OTHER_EMAIL, password: TEST_PASSWORD },
    })
    otherAccessToken = otherLoginRes.json().data.accessToken
  })

  afterAll(async () => {
    await app.prisma.note.deleteMany({ where: { userId: { in: [userId, otherUserId] } } })

    // AC2/AC3/AC4/AC6 create notes without cleaning up their enqueued jobs
    // (only AC1/AC5 remove the specific job they assert on) — drain both
    // queues here so leftover jobs don't leak into other test runs.
    const { embeddingQueue, graphQueue } = await import('../../../src/workers/queue-registry.js')
    await embeddingQueue.drain(true)
    await graphQueue.drain(true)

    await app.redis.del(`refresh:${userId}`)
    await app.redis.del(`refresh:${otherUserId}`)
    await app.prisma.user.delete({ where: { id: userId } })
    await app.prisma.user.delete({ where: { id: otherUserId } })
    await app.close()
  })

  function authHeaders(token: string = accessToken): { authorization: string } {
    return { authorization: `Bearer ${token}` }
  }

  it('AC1: creates a French note, detects language and tags, and enqueues an embedding job', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/notes',
      headers: authHeaders(),
      payload: { content: 'Acheter du pain demain' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.error).toBeNull()
    expect(body.data.userId).toBe(userId)
    expect(body.data.content).toBe('Acheter du pain demain')
    expect(body.data.tags).toEqual(['task'])
    expect(body.data.language).toBe('fr')
    expect(body.data.createdAt).toBeTruthy()

    const { embeddingQueue } = await import('../../../src/workers/queue-registry.js')
    const waiting = await embeddingQueue.getJobs(['waiting', 'delayed'])
    const job = waiting.find((j) => j.data.entityId === body.data.id)
    expect(job).toBeDefined()
    expect(job?.data).toEqual({ entityType: 'note', entityId: body.data.id })
    await job?.remove()
  })

  it('AC2: creates an English note and detects language as en', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/notes',
      headers: authHeaders(),
      payload: { content: 'Buy groceries tomorrow' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.data.language).toBe('en')
    expect(body.data.tags).toContain('task')
  })

  it('AC6: falls back to the reflection tag when no keyword matches', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/notes',
      headers: authHeaders(),
      payload: { content: 'The sky was a strange shade of orange tonight' },
    })

    expect(res.json().data.tags).toEqual(['reflection'])
  })

  it('AC3: lists only the caller notes sorted by createdAt descending', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/notes', headers: authHeaders() })

    expect(res.statusCode).toBe(200)
    const notes = res.json().data
    expect(notes.length).toBeGreaterThanOrEqual(3)
    expect(notes.every((n: { userId: string }) => n.userId === userId)).toBe(true)
    const timestamps = notes.map((n: { createdAt: string }) => new Date(n.createdAt).getTime())
    expect([...timestamps]).toEqual([...timestamps].sort((a, b) => b - a))
  })

  it('AC4: updates a note, re-computes language/tags, refreshes updatedAt, and preserves createdAt', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/notes',
      headers: authHeaders(),
      payload: { content: 'Buy groceries tomorrow' },
    })
    const created = createRes.json().data

    // Postgres' TIMESTAMP(3) column has millisecond precision; a short real
    // delay guarantees updatedAt actually advances past createdAt.
    await new Promise((resolve) => setTimeout(resolve, 20))

    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/notes/${created.id}`,
      headers: authHeaders(),
      payload: { content: 'Acheter du pain demain' },
    })

    expect(updateRes.statusCode).toBe(200)
    const updated = updateRes.json().data
    expect(updated.tags).toEqual(['task'])
    expect(updated.language).toBe('fr')
    expect(updated.createdAt).toBe(created.createdAt)
    expect(updated.updatedAt).not.toBe(created.updatedAt)
  })

  it('AC5: deletes a note and enqueues delete-graph-node; it no longer appears in the list', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/notes',
      headers: authHeaders(),
      payload: { content: 'Temporary note to delete' },
    })
    const created = createRes.json().data

    const deleteRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/notes/${created.id}`,
      headers: authHeaders(),
    })
    expect(deleteRes.statusCode).toBe(200)
    expect(deleteRes.json()).toEqual({ data: { deleted: true }, error: null })

    const listRes = await app.inject({ method: 'GET', url: '/api/v1/notes', headers: authHeaders() })
    const ids = listRes.json().data.map((n: { id: string }) => n.id)
    expect(ids).not.toContain(created.id)

    const { graphQueue } = await import('../../../src/workers/queue-registry.js')
    const waiting = await graphQueue.getJobs(['waiting', 'delayed'])
    const job = waiting.find((j) => j.name === 'delete-graph-node' && j.data.entityId === created.id)
    expect(job).toBeDefined()
    await job?.remove()
  })

  it('rejects every notes route with TOKEN_EXPIRED when called with no Authorization header', async () => {
    const responses = await Promise.all([
      app.inject({ method: 'POST', url: '/api/v1/notes', payload: { content: 'x' } }),
      app.inject({ method: 'GET', url: '/api/v1/notes' }),
      app.inject({ method: 'GET', url: '/api/v1/notes/some-id' }),
      app.inject({ method: 'PUT', url: '/api/v1/notes/some-id', payload: { content: 'x' } }),
      app.inject({ method: 'DELETE', url: '/api/v1/notes/some-id' }),
    ])
    for (const res of responses) {
      expect(res.statusCode).toBe(401)
      expect(res.json().error.code).toBe('TOKEN_EXPIRED')
    }
  })

  it('GET/PUT/DELETE on another user note id returns NOTE_NOT_FOUND', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/notes',
      headers: authHeaders(otherAccessToken),
      payload: { content: 'Belongs to the other user' },
    })
    const otherNoteId = createRes.json().data.id

    const getRes = await app.inject({ method: 'GET', url: `/api/v1/notes/${otherNoteId}`, headers: authHeaders() })
    expect(getRes.statusCode).toBe(404)
    expect(getRes.json().error.code).toBe('NOTE_NOT_FOUND')

    const putRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/notes/${otherNoteId}`,
      headers: authHeaders(),
      payload: { content: 'hijack attempt' },
    })
    expect(putRes.statusCode).toBe(404)
    expect(putRes.json().error.code).toBe('NOTE_NOT_FOUND')

    const deleteRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/notes/${otherNoteId}`,
      headers: authHeaders(),
    })
    expect(deleteRes.statusCode).toBe(404)
    expect(deleteRes.json().error.code).toBe('NOTE_NOT_FOUND')
  })

  // Deferred-work.md, Epic 10 review: "online-first, offline-fallback can
  // duplicate on an ambiguous timeout" — closed by reusing the same
  // idempotency ledger `/sync` already writes to (SyncOperation). These two
  // tests prove both halves of the fix: the classic create route itself
  // de-dupes a repeated call (mobile hook retrying an id it already sent),
  // and a *different* client (a subsequent `/sync` of the WatermelonDB
  // fallback row that used the same id) is recognized as already-applied
  // rather than creating a second note.
  it('idempotencyKey: a repeated online create with the same key returns the same note, not a duplicate', async () => {
    const idempotencyKey = randomUUID()

    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/notes',
      headers: authHeaders(),
      payload: { content: 'Sent once, arrives twice', idempotencyKey },
    })
    expect(first.statusCode).toBe(200)
    const firstNote = first.json().data

    // Simulates the mobile client believing its first request timed out and
    // retrying with the same client-generated key, even though the server
    // actually applied it the first time.
    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/notes',
      headers: authHeaders(),
      payload: { content: 'A different body — must be ignored', idempotencyKey },
    })
    expect(second.statusCode).toBe(200)
    const secondNote = second.json().data

    expect(secondNote.id).toBe(firstNote.id)
    expect(secondNote.content).toBe('Sent once, arrives twice')

    const notes = await app.prisma.note.findMany({ where: { userId, content: { contains: 'Sent once' } } })
    expect(notes).toHaveLength(1)
  })

  it('idempotencyKey: a later /sync of the same key is recognized as already-applied instead of duplicating', async () => {
    const idempotencyKey = randomUUID()

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/notes',
      headers: authHeaders(),
      payload: { content: 'Created online, client thought it failed', idempotencyKey },
    })
    const createdNote = createRes.json().data

    // The mobile fallback path: client believed the call above failed, wrote
    // an offline WatermelonDB row under a *different* local entityId but the
    // *same* idempotencyKey (its own record id — sync-executor.ts), and this
    // is that row's eventual sync.
    const localFallbackEntityId = randomUUID()
    const syncRes = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: {
        operations: [
          {
            idempotencyKey,
            operationType: 'create',
            entityType: 'note',
            entityId: localFallbackEntityId,
            payload: { content: 'Should never be written' },
            clientTimestamp: new Date().toISOString(),
          },
        ],
      },
    })

    expect(syncRes.json().data.results[0]).toMatchObject({ idempotencyKey, success: true })

    // No note was created under the offline fallback's local id...
    const phantomNote = await app.prisma.note.findUnique({ where: { id: localFallbackEntityId } })
    expect(phantomNote).toBeNull()
    // ...and the note the online call actually created is untouched.
    const untouched = await app.prisma.note.findUnique({ where: { id: createdNote.id } })
    expect(untouched?.content).toBe('Created online, client thought it failed')
  })
})
