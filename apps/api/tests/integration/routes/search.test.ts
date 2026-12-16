import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

const TEST_EMAIL = `test-search-${randomUUID()}@example.com`
const OTHER_EMAIL = `test-search-other-${randomUUID()}@example.com`
const TEST_PASSWORD = 'correct-horse-battery-staple'

describe('search routes (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherUserId: string
  let accessToken: string
  let noteId: string
  let dreamId: string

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

    // Written directly via Prisma (not the create routes) — the generated
    // `searchVector` column populates on INSERT regardless of how the row
    // was created, so this exercises the real Postgres generated-column +
    // GIN index path without needing the full note/dream create pipeline.
    const note = await app.prisma.note.create({
      data: { userId, content: 'Acheter des girafes en peluche pour le zoo local' },
    })
    noteId = note.id
    const dream = await app.prisma.dream.create({
      data: { userId, title: 'Le zoo abandonné', narrative: 'Des girafes erraient dans des couloirs vides.' },
    })
    dreamId = dream.id

    // A note the other user owns, containing the same search term — proves
    // userId scoping, not just that the tsquery itself matches.
    await app.prisma.note.create({ data: { userId: otherUserId, content: 'girafes girafes girafes' } })
  })

  afterAll(async () => {
    await app.prisma.note.deleteMany({ where: { userId: { in: [userId, otherUserId] } } })
    await app.prisma.dream.deleteMany({ where: scopedTo(userId) })
    await app.redis.del(`refresh:${userId}`)
    await app.redis.del(`refresh:${otherUserId}`)
    await app.prisma.user.delete({ where: { id: userId } })
    await app.prisma.user.delete({ where: { id: otherUserId } })
    await app.close()
  })

  function authHeaders(): { authorization: string } {
    return { authorization: `Bearer ${accessToken}` }
  }

  it('finds both the note and the dream matching the query, scoped to the caller', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=girafes',
      headers: authHeaders(),
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.error).toBeNull()
    const ids = body.data.map((r: { id: string }) => r.id)
    expect(ids).toContain(noteId)
    expect(ids).toContain(dreamId)
    expect(ids).toHaveLength(2)

    const dreamResult = body.data.find((r: { id: string }) => r.id === dreamId)
    expect(dreamResult.type).toBe('dream')
    expect(dreamResult.label).toBe('Le zoo abandonné')
    // \x01/\x02 sentinel markers, not literal <mark> tags — see
    // search-service.ts's comment on why (XSS: this snippet is rendered
    // client-side without escaping raw HTML in the note/dream's own text).
    expect(dreamResult.snippet).toContain('\x01girafes\x02')
  })

  it('returns no results for a word that appears nowhere', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=xylophoneinexistant',
      headers: authHeaders(),
    })

    expect(res.statusCode).toBe(200)
    expect(res.json().data).toEqual([])
  })

  it('rejects an empty query', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=',
      headers: authHeaders(),
    })

    expect(res.statusCode).toBe(400)
  })

  it('requires authentication', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/search?q=girafes' })
    expect(res.statusCode).toBe(401)
  })
})
