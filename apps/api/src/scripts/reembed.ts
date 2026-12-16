import { PrismaClient } from '../lib/prisma-client.js'
import { RETRY_JOB_OPTIONS, closeQueues, embeddingQueue } from '../workers/queue-registry.js'

// Story 16.1 AC8 — one-off, run once after switching to Gemini:
//   docker compose --env-file .env -f infrastructure/docker-compose.yml exec api \
//     node apps/api/dist/apps/api/src/scripts/reembed.js
// Queues every note and dream for a fresh embedding; the running
// embedding-worker does the work (with its quota backoff) and re-syncs the
// graph edges. Safe to run again: each job just overwrites the vector.
async function main(): Promise<void> {
  const prisma = new PrismaClient()
  try {
    const [notes, dreams] = await Promise.all([
      prisma.note.findMany({ where: { pendingTranscription: false }, select: { id: true } }),
      prisma.dream.findMany({ select: { id: true } }),
    ])
    await embeddingQueue.addBulk([
      ...notes.map((note) => ({
        name: 'generate-embeddings',
        data: { entityType: 'note' as const, entityId: note.id },
        opts: RETRY_JOB_OPTIONS,
      })),
      ...dreams.map((dream) => ({
        name: 'generate-embeddings',
        data: { entityType: 'dream' as const, entityId: dream.id },
        opts: RETRY_JOB_OPTIONS,
      })),
    ])
    console.log(`Queued ${notes.length} note(s) and ${dreams.length} dream(s) for re-embedding.`)
  } finally {
    await prisma.$disconnect()
    await closeQueues()
  }
}

await main()
