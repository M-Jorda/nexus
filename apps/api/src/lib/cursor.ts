import { NexusError } from './nexus-error.js'

// Opaque pagination cursor for `createdAt DESC, id DESC` ordered lists
// (deferred-work.md: "list() has no take/skip/cursor" was flagged since
// Story 2.1's review — cursor was chosen over offset because it stays
// correct as new rows are inserted between page fetches, which an offset
// would silently skip or duplicate). Encodes the last row of the previous
// page so the next query can resume with `(createdAt, id) < (that row)`.
interface Cursor {
  createdAt: Date
  id: string
}

export function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(JSON.stringify({ createdAt: createdAt.toISOString(), id }), 'utf-8').toString('base64url')
}

export function decodeCursor(raw: string): Cursor {
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf-8')) as { createdAt: string; id: string }
    const createdAt = new Date(parsed.createdAt)
    if (typeof parsed.id !== 'string' || Number.isNaN(createdAt.getTime())) {
      throw new Error('malformed cursor payload')
    }
    return { createdAt, id: parsed.id }
  } catch {
    throw new NexusError('INVALID_CURSOR', 400, 'Invalid pagination cursor')
  }
}

// `createdAt` alone isn't unique enough to resume a page without risking a
// skipped/duplicated row when two entries share the same millisecond — the
// tiebreak on `id` (also descending, arbitrary but stable since ids don't
// change) is what makes this safe to compose with `orderBy: [{ createdAt:
// 'desc' }, { id: 'desc' }]`.
export function cursorWhereClause(cursor: Cursor): Record<string, unknown> {
  return {
    OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: cursor.id } }],
  }
}
