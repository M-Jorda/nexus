import { Queue } from 'bullmq'
import { parseEnv } from '../config/env.js'

// BullMQ requires its own connection with maxRetriesPerRequest: null — the
// fastify.redis connection (plugins/redis.ts) doesn't set this and is used
// for unrelated refresh-token rotation (including a custom Lua command), so
// queues get a dedicated connection instead of reusing/mutating that one.
//
// Passed as plain options (not an instantiated `ioredis.Redis`) so BullMQ
// creates and owns its connections internally — pnpm resolves bullmq's own
// ioredis dependency to a different version than apps/api's direct one, and
// passing an already-constructed Redis instance across that boundary trips
// a structural type mismatch under `exactOptionalPropertyTypes`.
const redisUrl = new URL(parseEnv().NEXUS_REDIS_URL)
const connection = {
  host: redisUrl.hostname,
  port: Number(redisUrl.port) || 6379,
  password: redisUrl.password || undefined,
  // redis://host:6379/1 → database 1 (the test suite's, see
  // tests/load-real-env.ts); ioredis reads it from the URL by itself.
  db: Number(redisUrl.pathname.slice(1)) || 0,
  maxRetriesPerRequest: null,
}

export const embeddingQueue = new Queue('embedding-queue', { connection })
export const graphQueue = new Queue('graph-queue', { connection })
export const transcriptionQueue = new Queue('transcription-queue', { connection })
export const chatQueue = new Queue('chat-queue', { connection })
// Story 17.2: AI sorting of a note into Mémoire Items (Gemini).
export const sortQueue = new Queue('sort-queue', { connection })
// Hourly catch-up of notes the AI couldn't sort or embed (quota, outage).
export const maintenanceQueue = new Queue('maintenance-queue', { connection })

// Story 9.1 AC5: a transient failure (Gemini quota/5xx, Neo4j/DB down) must retry with
// exponential backoff, not fail the job outright — same values already used
// for the transcription queue's own job (routes/ai/transcribe.ts).
export const RETRY_JOB_OPTIONS = { attempts: 5, backoff: { type: 'exponential' as const, delay: 2000 } }

// Background AI work (the note sort): Gemini's free tier allows 15 requests a
// minute — 2 s … 16 s of backoff can't outlast a per-minute limit. 30 s →
// 8 min; what still fails is picked up by the hourly catch-up.
export const AI_RETRY_JOB_OPTIONS = { attempts: 5, backoff: { type: 'exponential' as const, delay: 30_000 } }

// Per-worker ceiling on Gemini calls (flash-lite: 15 RPM for transcription,
// sort and chat together): 6 + 6 leaves room for the chat.
export const GEMINI_WORKER_LIMITER = { max: 6, duration: 60_000 }

// Exported so transcription-worker.ts's Worker instance connects to the same
// Redis target as the queues above, without re-deriving it from env itself.
export { connection }

export async function closeQueues(): Promise<void> {
  await Promise.all([
    embeddingQueue.close(),
    graphQueue.close(),
    transcriptionQueue.close(),
    chatQueue.close(),
    sortQueue.close(),
    maintenanceQueue.close(),
  ])
}
