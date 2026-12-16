import { UnrecoverableError, Worker, type Job } from 'bullmq'
import { Prisma } from '@prisma/client'
import type { ChatQueryJob } from '@nexus/types'
import { PrismaClient } from '../lib/prisma-client.js'
import { answerQuestion } from '../services/rag-service.js'
import { chatErrorMessage, isRetryable } from '../services/ai/gemini-client.js'
import { chatQueryJobSchema } from '../schemas/chat-schema.js'
import { connection } from './queue-registry.js'

// Standalone client — this worker runs outside any Fastify request's
// lifecycle, same reasoning as embedding-worker.ts/transcription-worker.ts.
const prisma = new PrismaClient()

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'
}

export async function processChatQueryJob(job: Job<ChatQueryJob>): Promise<void> {
  const { chatQueryId, userId, question } = chatQueryJobSchema.parse(job.data)

  let result: Awaited<ReturnType<typeof answerQuestion>>
  try {
    result = await answerQuestion(prisma, userId, question)
  } catch (err) {
    // Story 16.1 AC5: while BullMQ still has retries left for a transient
    // failure (Gemini quota/5xx, DB hiccup), the row stays "pending" so the
    // app keeps waiting instead of showing an error that a retry would fix.
    // It becomes "failed" — with a French message, never the raw error — on
    // the last attempt, or at once for a failure a retry can't fix (refused
    // key, bad request), which is also marked unrecoverable for BullMQ.
    const retryable = isRetryable(err)
    const lastAttempt = !retryable || job.attemptsMade + 1 >= (job.opts.attempts ?? 1)
    if (lastAttempt) {
      try {
        await prisma.chatQuery.update({ where: { id: chatQueryId }, data: { status: 'failed', error: chatErrorMessage(err) } })
      } catch (updateErr) {
        // The row vanished (history deleted mid-query): nothing left to
        // update, not transient — let it drop.
        if (!isRecordNotFound(updateErr)) {
          throw updateErr
        }
        job.log(`ChatQuery ${chatQueryId} was deleted before the failure could be recorded`)
        return
      }
    }
    if (!retryable) {
      throw new UnrecoverableError(err instanceof Error ? err.message : String(err))
    }
    throw err
  }

  // Outside the try above: if Mel deleted the question while Gemini was
  // answering, a retry would only spend free-tier quota on an answer nobody
  // can see.
  try {
    await prisma.chatQuery.update({
      where: { id: chatQueryId },
      data: { answer: result.answer, sources: result.sources as unknown as Prisma.InputJsonValue, status: 'completed' },
    })
  } catch (updateErr) {
    if (!isRecordNotFound(updateErr)) {
      throw updateErr
    }
    job.log(`ChatQuery ${chatQueryId} was deleted before its answer could be saved`)
  }
}

let worker: Worker<ChatQueryJob> | null = null

export function startChatWorker(): Worker<ChatQueryJob> {
  if (worker) {
    return worker
  }
  worker = new Worker<ChatQueryJob>('chat-queue', processChatQueryJob, { connection })
  worker.on('failed', (job, err) => {
    console.error(`answer-question job ${job?.id} failed after ${job?.attemptsMade ?? '?'} attempt(s):`, err)
  })
  return worker
}

export async function closeChatWorker(): Promise<void> {
  await worker?.close()
  worker = null
  await prisma.$disconnect()
}
