import { mkdir, rename, stat, unlink } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { UnrecoverableError, Worker, type Job } from 'bullmq'
import { Prisma } from '@prisma/client'
import type { TranscribeAudioJob } from '@nexus/types'
import { PrismaClient } from '../lib/prisma-client.js'
import { transcribe } from '../services/ai/speech-service.js'
import { isRetryable } from '../services/ai/gemini-client.js'
import { tagNote } from '../services/ai/tagger-service.js'
import { transcribeAudioJobSchema } from '../schemas/ai-schema.js'
import { UPLOADS_DIR } from '../lib/audio-uploads.js'
import {
  AI_RETRY_JOB_OPTIONS,
  GEMINI_WORKER_LIMITER,
  RETRY_JOB_OPTIONS,
  connection,
  embeddingQueue,
  graphQueue,
  sortQueue,
} from './queue-registry.js'

// Standalone client — this worker runs outside any Fastify request's
// lifecycle, so there's no `fastify.prisma` decoration to reuse (same
// reasoning as infrastructure/scripts/seed.ts).
const prisma = new PrismaClient()

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'
}

// Best-effort, matching note-service.ts's `enqueueOrLog` resilience pattern
// — a Redis/BullMQ failure here must not turn an otherwise-successful
// transcription into a failed job (that would trigger pointless retries of
// the whole pipeline, including a second Whisper call).
async function enqueueOrLog(job: Job, jobName: string, enqueue: () => Promise<unknown>): Promise<void> {
  try {
    await enqueue()
  } catch (err) {
    job.log(`Failed to enqueue ${jobName}: ${String(err)}`)
  }
}

export const EMPTY_TRANSCRIPT_TEXT = "Dictée vide : aucun mot n'a été reconnu."
export const FAILED_TRANSCRIPT_TEXT = "Transcription impossible — l'audio est conservé sur le PC."

// A dictation that couldn't become text keeps its audio (uploads/audio/<dir>/,
// on the host through the compose volume) and the note says so instead of
// staying blank or "en attente" forever; the AI sort is skipped.
async function closeWithoutTranscript(
  job: Job,
  noteId: string,
  audioPath: string,
  dir: 'empty' | 'failed',
  content: string,
): Promise<void> {
  const size = await stat(audioPath)
    .then((info) => info.size)
    .catch(() => -1)
  let kept = audioPath
  try {
    await mkdir(join(UPLOADS_DIR, dir), { recursive: true })
    kept = join(UPLOADS_DIR, dir, basename(audioPath))
    await rename(audioPath, kept)
  } catch {
    // Keeping it where it is is fine too.
  }
  console.warn(`transcription: ${dir} for note ${noteId} (audio ${size} bytes kept at ${kept})`)
  // Mel, 2026-09-26: a dictation made away from the PC already carries the
  // phone's own transcript — keep and file it rather than a placeholder.
  const provisional = await prisma.note
    .findUnique({ where: { id: noteId }, select: { content: true } })
    .then((note) => note?.content.trim() ?? '')
  if (provisional) {
    await fileTranscript(job, noteId, provisional)
    return
  }
  try {
    await prisma.note.update({
      where: { id: noteId },
      data: { content, pendingTranscription: false, tags: [], language: null, sortedAt: new Date() },
    })
  } catch (err) {
    if (!isRecordNotFound(err)) {
      throw err
    }
    job.log(`Note ${noteId} no longer exists`)
  }
}

// Writes the transcript on its note and sends it down the note pipeline
// (embeddings, graph, AI sort); false when the note was deleted meanwhile.
async function fileTranscript(job: Job, noteId: string, text: string): Promise<boolean> {
  // Mirrors note-service.ts's create()/update() write pattern — a voice note
  // must be tagged and enter the embedding/graph pipeline exactly like any
  // other note, not silently skip it just because this write happens outside
  // a request handler. (See Review Findings, Story 3.1: previously bypassed.)
  const { language, tags } = tagNote(text)

  try {
    await prisma.note.update({
      where: { id: noteId },
      data: { content: text, pendingTranscription: false, language, tags },
    })
  } catch (err) {
    if (isRecordNotFound(err)) {
      // The note was deleted while transcription was in flight — nothing left
      // to write to. Not a transient failure, so don't let BullMQ retry it;
      // just clean up the now-orphaned audio file and stop.
      job.log(`Note ${noteId} no longer exists — discarding transcription result`)
      return false
    }
    throw err
  }

  await enqueueOrLog(job, 'generate-embeddings', () =>
    embeddingQueue.add('generate-embeddings', { entityType: 'note', entityId: noteId }, RETRY_JOB_OPTIONS),
  )
  await enqueueOrLog(job, 'sync-graph-node', () =>
    graphQueue.add('sync-graph-node', { entityType: 'note', entityId: noteId, operation: 'upsert' }),
  )
  // Story 17.2: a dictation is sorted once its transcript exists.
  await enqueueOrLog(job, 'sort-note', () => sortQueue.add('sort-note', { noteId }, AI_RETRY_JOB_OPTIONS))
  return true
}

export async function processTranscribeAudioJob(job: Job<TranscribeAudioJob>): Promise<void> {
  const { noteId, audioPath } = transcribeAudioJobSchema.parse(job.data)

  let text: string
  try {
    text = await transcribe(audioPath)
  } catch (err) {
    // Retried while attempts remain (quota, network); on the last one — or
    // at once for a failure a retry can't fix — close the note, keep the audio.
    const retryable = isRetryable(err)
    if (!retryable || job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
      await closeWithoutTranscript(job, noteId, audioPath, 'failed', FAILED_TRANSCRIPT_TEXT)
      if (!retryable) {
        throw new UnrecoverableError(err instanceof Error ? err.message : String(err))
      }
    }
    throw err
  }
  // Mel, 2026-09-25: a silent recording used to leave a blank note.
  if (text.trim().length === 0) {
    await closeWithoutTranscript(job, noteId, audioPath, 'empty', EMPTY_TRANSCRIPT_TEXT)
    return
  }

  if (!(await fileTranscript(job, noteId, text))) {
    await unlink(audioPath).catch(() => undefined)
    return
  }

  try {
    await unlink(audioPath)
  } catch (err) {
    // Best-effort cleanup — a leftover file on disk isn't worth failing an
    // otherwise-successful transcription job over.
    job.log(`Failed to delete audio file at ${audioPath}: ${String(err)}`)
  }
}

let worker: Worker<TranscribeAudioJob> | null = null

export function startTranscriptionWorker(): Worker<TranscribeAudioJob> {
  if (worker) {
    return worker
  }
  worker = new Worker<TranscribeAudioJob>('transcription-queue', processTranscribeAudioJob, {
    connection,
    limiter: GEMINI_WORKER_LIMITER,
  })
  worker.on('failed', (job, err) => {
    console.error(`transcribe-audio job ${job?.id} failed after ${job?.attemptsMade ?? '?'} attempt(s):`, err)
  })
  return worker
}

export async function closeTranscriptionWorker(): Promise<void> {
  await worker?.close()
  worker = null
  await prisma.$disconnect()
}
