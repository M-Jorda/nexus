import type { Driver } from 'neo4j-driver'
import type { PrismaClient } from '@prisma/client'
import type { GraphEdge, GraphNode, GraphNodesResponse } from '@nexus/types'

// Story 16.1: recalibrated for Gemini embeddings (measured 2026-09-25 on
// Mel's notes: unrelated notes still score 0.63–0.78, the same-topic trio
// 0.83–0.86) — 0.75 was tuned for nomic-embed-text.
const SIMILARITY_THRESHOLD = 0.8
const MAX_EDGES_PER_NODE = 20

// Unlike every other `*-service.ts` in this codebase (which take
// `FastifyInstance` and reach into `fastify.prisma`/`fastify.neo4j`), this
// service takes its dependencies directly — it's the only service called
// from both a route handler (which has a FastifyInstance) and a standalone
// BullMQ worker (graph-worker.ts, which — like transcription-worker.ts —
// runs outside any Fastify request lifecycle and owns its own driver/client
// instances). Taking the raw `Driver`/`PrismaClient` lets both callers share
// this logic instead of duplicating it.

export function cosineSimilarity(a: number[], b: number[]): number {
  // Story 16.1: vectors of different sizes (e.g. after changing
  // NEXUS_GEMINI_EMBEDDING_DIMS) come from unrelated spaces — comparing them
  // would produce noise, not a similarity. Same-size vectors from the old
  // model are replaced by the one-off re-embed (scripts/reembed.ts).
  if (a.length !== b.length) {
    return 0
  }
  let dot = 0
  let normA = 0
  let normB = 0
  const length = a.length
  for (let i = 0; i < length; i += 1) {
    dot += a[i]! * b[i]!
    normA += a[i]! * a[i]!
    normB += b[i]! * b[i]!
  }
  if (normA === 0 || normB === 0) {
    return 0
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}

export async function upsertNode(neo4jDriver: Driver, node: GraphNode): Promise<void> {
  const session = neo4jDriver.session()
  try {
    await session.run(
      `MERGE (n:Node {id: $id})
       SET n.type = $type, n.userId = $userId, n.label = $label, n.createdAt = $createdAt`,
      node,
    )
  } finally {
    await session.close()
  }
}

// DETACH DELETE removes the node's edges along with it — matches Story 9.1
// AC4's "the Neo4j node and all its SIMILAR_TO edges are deleted".
export async function deleteNode(neo4jDriver: Driver, id: string): Promise<void> {
  const session = neo4jDriver.session()
  try {
    await session.run('MATCH (n:Node {id: $id}) DETACH DELETE n', { id })
  } finally {
    await session.close()
  }
}

interface EmbeddedEntity {
  id: string
  type: 'note' | 'dream'
  embedding: number[]
}

// Reads every other embedded entity the user owns (Postgres is the source of
// truth for embeddings — architecture.md: Neo4j stores topology only, never
// embeddings), scores each against `entityId`'s own embedding, and writes
// SIMILAR_TO edges in Neo4j for the pairs that clear the threshold, capped
// at the top 20 by score (Story 9.2 AC1/AC2).
export async function computeEdges(
  neo4jDriver: Driver,
  prisma: PrismaClient,
  userId: string,
  entityType: 'note' | 'dream',
  entityId: string,
): Promise<void> {
  const [notes, dreams] = await Promise.all([
    prisma.note.findMany({ where: { userId }, select: { id: true, embedding: true } }),
    prisma.dream.findMany({ where: { userId }, select: { id: true, embedding: true } }),
  ])

  const candidates: EmbeddedEntity[] = [
    ...notes.map((n): EmbeddedEntity => ({ id: n.id, type: 'note', embedding: n.embedding })),
    ...dreams.map((d): EmbeddedEntity => ({ id: d.id, type: 'dream', embedding: d.embedding })),
  ]

  const source = candidates.find((c) => c.id === entityId && c.type === entityType)
  if (!source || source.embedding.length === 0) {
    return
  }

  const scored = candidates
    .filter((c) => c.id !== entityId && c.embedding.length > 0)
    .map((c) => ({ id: c.id, score: cosineSimilarity(source.embedding, c.embedding) }))
    .filter((c) => c.score > SIMILARITY_THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_EDGES_PER_NODE)

  const session = neo4jDriver.session()
  try {
    // Edges for this node are entirely recomputed each time (delete then
    // recreate) rather than diffed — simpler and correct since this job only
    // runs after a content change, which can invalidate any previous score.
    // Wrapped in a single write transaction so a crash between the delete
    // and the re-insert can't leave the node edge-less until its next edit.
    await session.executeWrite(async (tx) => {
      await tx.run('MATCH (source:Node {id: $entityId})-[edge:SIMILAR_TO]-() DELETE edge', { entityId })
      if (scored.length > 0) {
        await tx.run(
          `MATCH (source:Node {id: $entityId})
           UNWIND $edges AS edge
           MATCH (target:Node {id: edge.id})
           MERGE (source)-[r:SIMILAR_TO]-(target)
           SET r.score = edge.score, r.computedAt = $computedAt`,
          { entityId, edges: scored, computedAt: new Date().toISOString() },
        )
      }
    })
  } finally {
    await session.close()
  }
}

export async function getNodes(
  neo4jDriver: Driver,
  userId: string,
  type?: 'note' | 'dream',
): Promise<GraphNodesResponse> {
  const session = neo4jDriver.session()
  try {
    // `type` is only included in the params map when set — the Neo4j driver
    // can't pack an `undefined` value onto the Bolt wire, so the param key
    // itself must be conditionally omitted rather than passed as undefined.
    const nodesResult = await session.run(
      `MATCH (n:Node {userId: $userId})
       ${type ? 'WHERE n.type = $type' : ''}
       RETURN n.id AS id, n.type AS type, n.userId AS userId, n.label AS label, n.createdAt AS createdAt`,
      type ? { userId, type } : { userId },
    )
    const nodes: GraphNode[] = nodesResult.records.map((record) => ({
      id: record.get('id'),
      type: record.get('type'),
      userId: record.get('userId'),
      label: record.get('label'),
      createdAt: record.get('createdAt'),
    }))

    if (nodes.length === 0) {
      return { nodes: [], edges: [] }
    }

    // AC2: a `type` filter narrows which *nodes* come back, but an edge must
    // survive as long as EITHER endpoint is in the filtered set — a note↔dream
    // edge is valid and must render even when only notes were requested.
    // Deduping the two directions Cypher returns for an undirected `-[r]-`
    // pattern must not key off `$nodeIds` membership (a prior version used
    // `source.id < target.id` combined with `source.id IN $nodeIds`, which
    // silently dropped any cross-type edge where the non-`$nodeIds` endpoint
    // happened to sort first) — order the pair by id purely for dedup, then
    // let `DISTINCT` collapse the two traversal directions of the same edge.
    const nodeIds = nodes.map((n) => n.id)
    const edgesResult = await session.run(
      `MATCH (a:Node)-[r:SIMILAR_TO]-(b:Node)
       WHERE a.userId = $userId AND b.userId = $userId AND (a.id IN $nodeIds OR b.id IN $nodeIds)
       WITH r, CASE WHEN a.id < b.id THEN a ELSE b END AS source, CASE WHEN a.id < b.id THEN b ELSE a END AS target
       RETURN DISTINCT source.id AS source, target.id AS target, r.score AS score, r.computedAt AS computedAt`,
      { nodeIds, userId },
    )
    const edges: GraphEdge[] = edgesResult.records.map((record) => ({
      source: record.get('source'),
      target: record.get('target'),
      score: record.get('score'),
      computedAt: record.get('computedAt'),
    }))

    return { nodes, edges }
  } finally {
    await session.close()
  }
}
