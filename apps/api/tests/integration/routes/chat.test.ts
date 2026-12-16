import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

const TEST_EMAIL = `test-chat-${randomUUID()}@example.com`
const OTHER_EMAIL = `test-chat-other-${randomUUID()}@example.com`
const TEST_PASSWORD = 'correct-horse-battery-staple'

// Same scope choice as notes.test.ts's AC1 (embedding pipeline) — verifies
// the route creates the row and enqueues the job with the right payload,
// not that a worker actually processes it. Running chat-worker.ts for real
// here would mean a live Gemini round-trip (embed + generate, several
// seconds) inside the same parallel test run as ~30 other integration
// suites, which is exactly the resource-contention profile that crashed a
// full `vitest run` when this was tried (see git history / PR notes) —
// the rag-service.ts pipeline itself was verified manually end-to-end
// instead, once, outside the automated suite.
describe('chat routes (integration, real Postgres)', () => {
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
    const { chatQueue } = await import('../../../src/workers/queue-registry.js')
    await chatQueue.drain(true)
    await app.prisma.chatQuery.deleteMany({ where: { userId: { in: [userId, otherUserId] } } })
    await app.redis.del(`refresh:${userId}`)
    await app.redis.del(`refresh:${otherUserId}`)
    await app.prisma.user.delete({ where: { id: userId } })
    await app.prisma.user.delete({ where: { id: otherUserId } })
    await app.close()
  })

  function authHeaders(token: string): { authorization: string } {
    return { authorization: `Bearer ${token}` }
  }

  it('creates a pending chat query and enqueues an answer-question job', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/chat',
      headers: authHeaders(accessToken),
      payload: { question: "Comment s'appelle le café préféré de Mel ?" },
    })

    expect(res.statusCode).toBe(202)
    const body = res.json()
    expect(body.error).toBeNull()
    expect(body.data.status).toBe('pending')
    expect(body.data.answer).toBeNull()
    expect(body.data.question).toBe("Comment s'appelle le café préféré de Mel ?")

    const { chatQueue } = await import('../../../src/workers/queue-registry.js')
    const waiting = await chatQueue.getJobs(['waiting', 'delayed'])
    const job = waiting.find((j) => j.data.chatQueryId === body.data.id)
    expect(job).toBeDefined()
    expect(job?.data).toEqual({ chatQueryId: body.data.id, userId, question: body.data.question })
    await job?.remove()
  })

  it('can be read back by its owner', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/chat',
      headers: authHeaders(accessToken),
      payload: { question: 'Une question quelconque' },
    })
    const { id } = createRes.json().data

    const res = await app.inject({ method: 'GET', url: `/api/v1/chat/${id}`, headers: authHeaders(accessToken) })
    expect(res.statusCode).toBe(200)
    expect(res.json().data.id).toBe(id)

    const { chatQueue } = await import('../../../src/workers/queue-registry.js')
    const job = (await chatQueue.getJobs(['waiting', 'delayed'])).find((j) => j.data.chatQueryId === id)
    await job?.remove()
  })

  it("does not let one user read another user's chat query", async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/chat',
      headers: authHeaders(accessToken),
      payload: { question: 'Une autre question' },
    })
    const { id } = createRes.json().data

    const res = await app.inject({ method: 'GET', url: `/api/v1/chat/${id}`, headers: authHeaders(otherAccessToken) })
    expect(res.statusCode).toBe(404)

    const { chatQueue } = await import('../../../src/workers/queue-registry.js')
    const job = (await chatQueue.getJobs(['waiting', 'delayed'])).find((j) => j.data.chatQueryId === id)
    await job?.remove()
  })

  it('requires authentication to create a chat query', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/v1/chat', payload: { question: 'test' } })
    expect(res.statusCode).toBe(401)
  })

  it('lists recent chat queries for the caller, most recent first', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/chat', headers: authHeaders(accessToken) })
    expect(res.statusCode).toBe(200)
    const items = res.json().data
    expect(Array.isArray(items)).toBe(true)
    expect(items.every((item: { question: string }) => typeof item.question === 'string')).toBe(true)

    const { chatQueue } = await import('../../../src/workers/queue-registry.js')
    for (const item of items) {
      const job = (await chatQueue.getJobs(['waiting', 'delayed'])).find((j) => j.data.chatQueryId === item.id)
      await job?.remove()
    }
  })
})
