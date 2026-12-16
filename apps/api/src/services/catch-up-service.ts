import type { PrismaClient } from '@prisma/client'

// Mel, 2026-09-25: when Gemini is over quota (15/min, 500/day on the free
// tier) or down, a note's sort or embedding job can run out of retries. The
// hourly catch-up (workers/maintenance-worker.ts) queues them again, so
// nothing is lost — the AI just files it later.

// The AI sort went live on this day; older notes are not sorted
// retroactively (Mel's earlier notes are tests).
const SORT_SINCE = new Date('2026-09-25T00:00:00Z')
// Leave in-flight work alone: only notes older than this are picked up.
const SETTLE_MS = 10 * 60 * 1000
const BATCH = 50

interface CatchUp {
  sortNoteIds: string[]
  embedNoteIds: string[]
  embedDreamIds: string[]
}

export async function findCatchUp(prisma: PrismaClient, now = new Date()): Promise<CatchUp> {
  const settled = new Date(now.getTime() - SETTLE_MS)
  const [unsorted, notes, dreams] = await Promise.all([
    prisma.note.findMany({
      where: {
        sortedAt: null,
        pendingTranscription: false,
        createdAt: { gte: SORT_SINCE, lte: settled },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: BATCH,
    }),
    prisma.note.findMany({
      where: {
        embedding: { isEmpty: true },
        pendingTranscription: false,
        createdAt: { lte: settled },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: BATCH,
    }),
    prisma.dream.findMany({
      where: { embedding: { isEmpty: true }, createdAt: { lte: settled } },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: BATCH,
    }),
  ])
  return {
    sortNoteIds: unsorted.map((n) => n.id),
    embedNoteIds: notes.map((n) => n.id),
    embedDreamIds: dreams.map((d) => d.id),
  }
}

// Mel, 2026-10-06 — « Traiter maintenant » in the notes: this user's notes
// the AI hasn't sorted yet, without waiting for the hourly catch-up (nor
// its settling delay: Mel asks).
export async function findUnsortedForUser(prisma: PrismaClient, userId: string): Promise<string[]> {
  const notes = await prisma.note.findMany({
    where: { userId, sortedAt: null, pendingTranscription: false, createdAt: { gte: SORT_SINCE } },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
    take: BATCH,
  })
  return notes.map((note) => note.id)
}
