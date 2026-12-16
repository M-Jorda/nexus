import { describe, expect, it, vi } from 'vitest'
import type { Driver, Session } from 'neo4j-driver'
import { computeEdges, cosineSimilarity, deleteNode, getNodes, upsertNode } from './graph-service.js'

describe('cosineSimilarity', () => {
  it('returns 1 for identical vectors', () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1)
  })

  it('returns 0 for orthogonal vectors', () => {
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0)
  })

  it('returns -1 for opposite vectors', () => {
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1)
  })

  it('returns 0 for a zero-length vector rather than NaN', () => {
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0)
  })
})

// neo4j-driver's QueryResult requires a `summary` field the tests don't care
// about — this stub satisfies the type without asserting on it anywhere.
function fakeQueryResult(): Awaited<ReturnType<Session['run']>> {
  return { records: [] } as unknown as Awaited<ReturnType<Session['run']>>
}

function makeFakeSession() {
  const run = vi.fn().mockResolvedValue(fakeQueryResult())
  const close = vi.fn().mockResolvedValue(undefined)
  // `executeWrite` just runs the callback against the same `run` mock, as a
  // stand-in transaction object — good enough for tests that only assert on
  // which queries/params were passed to `run`.
  const executeWrite = vi.fn((work: (tx: { run: typeof run }) => unknown) => work({ run }))
  return { run, close, executeWrite } as unknown as Session
}

function makeFakeDriver(session: Session): Driver {
  return { session: () => session } as unknown as Driver
}

describe('upsertNode / deleteNode', () => {
  it('runs a MERGE query with the node properties and closes the session', async () => {
    const session = makeFakeSession()
    const driver = makeFakeDriver(session)

    await upsertNode(driver, {
      id: 'note-1',
      type: 'note',
      userId: 'user-1',
      label: 'Test note',
      createdAt: '2026-01-01T00:00:00.000Z',
    })

    expect(session.run).toHaveBeenCalledWith(expect.stringContaining('MERGE'), expect.objectContaining({ id: 'note-1' }))
    expect(session.close).toHaveBeenCalled()
  })

  it('closes the session even when the query throws', async () => {
    const session = makeFakeSession()
    vi.mocked(session.run).mockRejectedValue(new Error('boom'))
    const driver = makeFakeDriver(session)

    await expect(deleteNode(driver, 'note-1')).rejects.toThrow('boom')
    expect(session.close).toHaveBeenCalled()
  })
})

describe('computeEdges', () => {
  it('AC1/AC2: writes edges only for pairs above the threshold, capped at 20, sorted by score', async () => {
    const session = makeFakeSession()
    const driver = makeFakeDriver(session)

    const sourceEmbedding = [1, 0, 0]
    // 25 candidates: 21 near-identical to source (score > 0.8), 4 orthogonal (score 0).
    const similarCandidates = Array.from({ length: 21 }, (_, i) => ({
      id: `similar-${i}`,
      embedding: [0.99, 0.01, 0],
    }))
    const dissimilarCandidates = Array.from({ length: 4 }, (_, i) => ({
      id: `dissimilar-${i}`,
      embedding: [0, 1, 0],
    }))

    const prisma = {
      note: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'source', embedding: sourceEmbedding },
          ...similarCandidates,
          ...dissimilarCandidates,
        ]),
      },
      dream: {
        findMany: vi.fn().mockResolvedValue([]),
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any

    await computeEdges(driver, prisma, 'user-1', 'note', 'source')

    // First call deletes existing edges, second writes the new (capped) batch.
    expect(session.run).toHaveBeenCalledTimes(2)
    const writeCall = vi.mocked(session.run).mock.calls[1]!
    const params = writeCall[1] as { edges: Array<{ id: string; score: number }> }
    expect(params.edges).toHaveLength(20)
    expect(params.edges.every((e) => e.id.startsWith('similar-'))).toBe(true)
    expect(params.edges[0]!.score).toBeGreaterThanOrEqual(params.edges[19]!.score)
  })

  it('skips writing when the source entity has no embedding yet', async () => {
    const session = makeFakeSession()
    const driver = makeFakeDriver(session)
    const prisma = {
      note: { findMany: vi.fn().mockResolvedValue([{ id: 'source', embedding: [] }]) },
      dream: { findMany: vi.fn().mockResolvedValue([]) },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any

    await computeEdges(driver, prisma, 'user-1', 'note', 'source')

    expect(session.run).not.toHaveBeenCalled()
  })
})

describe('getNodes', () => {
  it('AC2: filters nodes by type without a type param when omitted', async () => {
    const session = makeFakeSession()
    vi.mocked(session.run).mockResolvedValueOnce(fakeQueryResult())
    const driver = makeFakeDriver(session)

    await getNodes(driver, 'user-1')

    const [, params] = vi.mocked(session.run).mock.calls[0]!
    expect(params).toEqual({ userId: 'user-1' })
  })

  it('returns an empty edges array without querying edges when there are no nodes', async () => {
    const session = makeFakeSession()
    vi.mocked(session.run).mockResolvedValueOnce(fakeQueryResult())
    const driver = makeFakeDriver(session)

    const result = await getNodes(driver, 'user-1', 'note')

    expect(result).toEqual({ nodes: [], edges: [] })
    expect(session.run).toHaveBeenCalledTimes(1)
  })
})
