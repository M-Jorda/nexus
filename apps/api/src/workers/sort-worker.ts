import { UnrecoverableError, Worker, type Job } from 'bullmq'
import { z } from 'zod'
import type { SortNoteJob } from '@nexus/types'
import { PrismaClient } from '../lib/prisma-client.js'
import { isRetryable } from '../services/ai/gemini-client.js'
import { sortNote } from '../services/sort-service.js'
import { classifySoon } from '../services/note-genre-service.js'
import { mentionsBody } from '../services/coach-service.js'
import {
  AI_RETRY_JOB_OPTIONS,
  GEMINI_WORKER_LIMITER,
  connection,
  maintenanceQueue,
} from './queue-registry.js'

// Story 17.2 — standalone client, same reasoning as embedding-worker.ts.
const prisma = new PrismaClient()

const sortNoteJobSchema = z.object({ noteId: z.string().uuid() })

export async function processSortNoteJob(job: Job<SortNoteJob>): Promise<void> {
  const { noteId } = sortNoteJobSchema.parse(job.data)
  try {
    const outcome = await sortNote(prisma, noteId)
    job.log(`note ${noteId}: ${outcome}`)
    // Mel, 2026-10-05: then filed in Esprit (genre, importance).
    if (outcome === 'sorted') await classifySoon()
    // Epic 20 (FR-46): a note about the body may link to training / meals.
    if (outcome === 'sorted') {
      const note = await prisma.note.findUnique({
        where: { id: noteId },
        select: { content: true },
      })
      if (note && mentionsBody(note.content)) {
        await maintenanceQueue
          .add(
            'coach-note-link',
            { noteId },
            { ...AI_RETRY_JOB_OPTIONS, removeOnComplete: true, removeOnFail: 100 },
          )
          .catch((err) => job.log(`could not queue the coach note link: ${String(err)}`))
      }
    }
  } catch (err) {
    // Quota/5xx → BullMQ backoff (FR-33: queued and retried, never
    // dropped); a refused key or rejected request won't fix itself.
    if (!isRetryable(err)) {
      throw new UnrecoverableError(err instanceof Error ? err.message : String(err))
    }
    throw err
  }
}

let worker: Worker<SortNoteJob> | null = null

export function startSortWorker(): Worker<SortNoteJob> {
  if (worker) {
    return worker
  }
  worker = new Worker<SortNoteJob>('sort-queue', processSortNoteJob, {
    connection,
    limiter: GEMINI_WORKER_LIMITER,
  })
  worker.on('failed', (job, err) => {
    console.error(
      `sort-note job ${job?.id} failed after ${job?.attemptsMade ?? '?'} attempt(s):`,
      err,
    )
  })
  return worker
}

export async function closeSortWorker(): Promise<void> {
  await worker?.close()
  worker = null
  await prisma.$disconnect()
}
