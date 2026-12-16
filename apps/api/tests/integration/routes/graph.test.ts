import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'
import * as graphService from '../../../src/services/graph-service.js'

loadRealEnv()

const TEST_EMAIL = `test-graph-${randomUUID()}@example.com`
const TEST_PASSWORD = 'correct-horse-battery-staple'

// Exercises the real Neo4j container (already part of docker-compose) end to
// end, but bypasses BullMQ/Gemini — embeddings are seeded directly into
// Postgres and graph-service functions are called directly, mirroring what
// embedding-worker.ts/graph-worker.ts do, without depending on a live queue
// or external Gemini call inside the test suite.
describe('graph routes (integration, real Postgres + Neo4j)', () => {
  let app: FastifyInstance
  let userId: string
  let accessToken: string
  let noteAId: string
  let noteBId: string
  let dreamId: string
  let similarDreamId: string

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    const { hashPassword } = await import('../../../src/lib/password.js')

    app = buildApp()
    await app.ready()

    const passwordHash = await hashPassword(TEST_PASSWORD)
    const user = await app.prisma.user.create({ data: { email: TEST_EMAIL, passwordHash } })
    userId = user.id

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: TEST_EMAIL, password: TEST_PASSWORD },
    })
    accessToken = loginRes.json().data.accessToken

    // Two near-identical embeddings (note A/B) and one orthogonal (dream) —
    // A/B should end up connected by a SIMILAR_TO edge, the dream shouldn't.
    const noteA = await app.prisma.note.create({
      data: { userId, content: 'Thinking about the ocean', embedding: [1, 0, 0] },
    })
    const noteB = await app.prisma.note.create({
      data: { userId, content: 'More thoughts on the sea', embedding: [0.99, 0.02, 0] },
    })
    const dream = await app.prisma.dream.create({
      data: { userId, narrative: 'A dream about mountains', embedding: [0, 1, 0] },
    })
    // A third embedding near the note-A/B cluster but on a Dream — this is
    // what actually exercises AC2's "cross-type edges are valid" clause.
    // Regression test for a bug where getNodes's dedup ordering (by node id)
    // could coincide with the $nodeIds filter and silently drop exactly this
    // kind of edge depending on UUID sort order.
    const similarDream = await app.prisma.dream.create({
      data: { userId, narrative: 'Also thinking about the sea', embedding: [0.97, 0.05, 0] },
    })
    noteAId = noteA.id
    noteBId = noteB.id
    dreamId = dream.id
    similarDreamId = similarDream.id

    for (const [entityType, entityId] of [
      ['note', noteAId],
      ['note', noteBId],
      ['dream', dreamId],
      ['dream', similarDreamId],
    ] as const) {
      await graphService.upsertNode(app.neo4j, {
        id: entityId,
        type: entityType,
        userId,
        label: `label-${entityId}`,
        createdAt: new Date().toISOString(),
      })
    }
    await graphService.computeEdges(app.neo4j, app.prisma, userId, 'note', noteAId)
    await graphService.computeEdges(app.neo4j, app.prisma, userId, 'note', noteBId)
    await graphService.computeEdges(app.neo4j, app.prisma, userId, 'dream', similarDreamId)
  })

  afterAll(async () => {
    for (const id of [noteAId, noteBId, dreamId, similarDreamId]) {
      await graphService.deleteNode(app.neo4j, id)
    }
    await app.prisma.note.deleteMany({ where: scopedTo(userId) })
    await app.prisma.dream.deleteMany({ where: scopedTo(userId) })
    await app.redis.del(`refresh:${userId}`)
    await app.prisma.user.delete({ where: { id: userId } })
    await app.close()
  })

  function authHeaders(): { authorization: string } {
    return { authorization: `Bearer ${accessToken}` }
  }

  it('AC1: GET /graph/nodes returns nodes and edges for the authenticated user', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/graph/nodes', headers: authHeaders() })

    expect(res.statusCode).toBe(200)
    const body = res.json().data
    const nodeIds = body.nodes.map((n: { id: string }) => n.id)
    expect(nodeIds).toEqual(expect.arrayContaining([noteAId, noteBId, dreamId]))
  })

  it('Story 9.2 AC1: similar notes are connected by a SIMILAR_TO edge above the threshold', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/graph/nodes', headers: authHeaders() })
    const edges = res.json().data.edges as Array<{ source: string; target: string; score: number }>

    const edge = edges.find(
      (e) => (e.source === noteAId && e.target === noteBId) || (e.source === noteBId && e.target === noteAId),
    )
    expect(edge).toBeDefined()
    expect(edge!.score).toBeGreaterThan(0.75)
  })

  it('the dissimilar dream has no edge to the notes', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/graph/nodes', headers: authHeaders() })
    const edges = res.json().data.edges as Array<{ source: string; target: string }>

    const edgeToDream = edges.find((e) => e.source === dreamId || e.target === dreamId)
    expect(edgeToDream).toBeUndefined()
  })

  it('AC2: GET /graph/nodes?type=note returns only note nodes', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/graph/nodes?type=note', headers: authHeaders() })

    expect(res.statusCode).toBe(200)
    const nodes = res.json().data.nodes as Array<{ id: string; type: string }>
    expect(nodes.every((n) => n.type === 'note')).toBe(true)
    expect(nodes.map((n) => n.id)).toEqual(expect.arrayContaining([noteAId, noteBId]))
    expect(nodes.map((n) => n.id)).not.toContain(dreamId)
  })

  it('AC2: cross-type edges (note <-> dream) are retained even when filtering to type=note', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/graph/nodes?type=note', headers: authHeaders() })

    expect(res.statusCode).toBe(200)
    const edges = res.json().data.edges as Array<{ source: string; target: string }>
    const crossTypeEdges = edges.filter(
      (e) =>
        (e.source === similarDreamId && (e.target === noteAId || e.target === noteBId)) ||
        (e.target === similarDreamId && (e.source === noteAId || e.source === noteBId)),
    )
    // similarDream is above the similarity threshold against both noteA and
    // noteB — both cross-type edges must survive the `type=note` filter.
    expect(crossTypeEdges).toHaveLength(2)
  })

  it('rejects GET /graph/nodes with TOKEN_EXPIRED when called with no Authorization header', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/graph/nodes' })
    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('TOKEN_EXPIRED')
  })
})
