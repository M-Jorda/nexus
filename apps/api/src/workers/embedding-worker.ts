import { UnrecoverableError, Worker, type Job } from 'bullmq'
import { Prisma } from '@prisma/client'
import type { GenerateEmbeddingsJob } from '@nexus/types'
import { PrismaClient } from '../lib/prisma-client.js'
import { generateEmbedding } from '../services/ai/embedding-service.js'
import { isRetryable } from '../services/ai/gemini-client.js'
import { generateEmbeddingsJobSchema } from '../schemas/graph-schema.js'
import { connection, graphQueue } from './queue-registry.js'

// Standalone client — this worker runs outside any Fastify request's
// lifecycle, so there's no `fastify.prisma` decoration to reuse (same
// reasoning as transcription-worker.ts).
const prisma = new PrismaClient()

// Same helper as note-service.ts/dream-service.ts/etc.
function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'
}

async function enqueueOrLog(job: Job, jobName: string, enqueue: () => Promise<unknown>): Promise<void> {
  try {
    await enqueue()
  } catch (err) {
    job.log(`Failed to enqueue ${jobName}: ${String(err)}`)
  }
}

async function textFor(entityType: 'note' | 'dream', entityId: string): Promise<string | null> {
  if (entityType === 'note') {
    const note = await prisma.note.findUnique({ where: { id: entityId }, select: { content: true } })
    return note?.content ?? null
  }
  const dream = await prisma.dream.findUnique({
    where: { id: entityId },
    select: { title: true, narrative: true },
  })
  if (!dream) {
    return null
  }
  return dream.title ? `${dream.title}\n${dream.narrative}` : dream.narrative
}

async function processGenerateEmbeddingsJob(job: Job<GenerateEmbeddingsJob>): Promise<void> {
  const { entityType, entityId } = generateEmbeddingsJobSchema.parse(job.data)

  const text = await textFor(entityType, entityId)
  if (text === null) {
    // Entity was deleted while this job was queued/retrying — nothing left
    // to embed. Not transient, so don't let BullMQ retry it.
    job.log(`${entityType} ${entityId} no longer exists — skipping embedding`)
    return
  }

  let embedding: number[]
  try {
    embedding = await generateEmbedding(text, 'document')
  } catch (err) {
    // Quota/5xx → BullMQ backoff (RETRY_JOB_OPTIONS); a refused key or a
    // rejected request fails the same way every time — don't retry it.
    if (!isRetryable(err)) {
      throw new UnrecoverableError(err instanceof Error ? err.message : String(err))
    }
    throw err
  }

  // Only a delete-between-check-and-write race is expected/safe to ignore
  // here — any other failure (e.g. a transient DB error) must propagate so
  // BullMQ retries the job instead of silently discarding a real embedding.
  try {
    if (entityType === 'note') {
      await prisma.note.update({ where: { id: entityId }, data: { embedding } })
    } else {
      await prisma.dream.update({ where: { id: entityId }, data: { embedding } })
    }
  } catch (err) {
    if (!isRecordNotFound(err)) {
      throw err
    }
    job.log(`${entityType} ${entityId} was deleted before the embedding could be saved`)
    return
  }

  await enqueueOrLog(job, 'sync-graph-node', () =>
    graphQueue.add('sync-graph-node', { entityType, entityId, operation: 'upsert' }),
  )
}

let worker: Worker<GenerateEmbeddingsJob> | null = null

export function startEmbeddingWorker(): Worker<GenerateEmbeddingsJob> {
  if (worker) {
    return worker
  }
  worker = new Worker<GenerateEmbeddingsJob>('embedding-queue', processGenerateEmbeddingsJob, { connection })
  worker.on('failed', (job, err) => {
    console.error(`generate-embeddings job ${job?.id} failed after ${job?.attemptsMade ?? '?'} attempt(s):`, err)
  })
  return worker
}

export async function closeEmbeddingWorker(): Promise<void> {
  await worker?.close()
  worker = null
  await prisma.$disconnect()
}
