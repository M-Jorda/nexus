import type { FastifyInstance } from 'fastify'
import type { ChatQuery as PrismaChatQuery } from '@prisma/client'
import type { ChatQuery, ChatSource } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import type { CreateChatQueryInput } from '../schemas/chat-schema.js'
import { RETRY_JOB_OPTIONS, chatQueue } from '../workers/queue-registry.js'

function toApiChatQuery(row: PrismaChatQuery): ChatQuery {
  return {
    id: row.id,
    question: row.question,
    answer: row.answer,
    sources: (row.sources as ChatSource[] | null) ?? null,
    status: row.status as ChatQuery['status'],
    error: row.error,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

// Route-facing only — never touches Gemini itself (ARCH-9). Creates the row
// as "pending" and enqueues the job; workers/chat-worker.ts does the actual
// retrieval + generation and writes the answer back onto this same row,
// exactly mirroring how note-service.ts's voice-note path leaves
// `pendingTranscription: true` for transcription-worker.ts to resolve.
export async function create(fastify: FastifyInstance, userId: string, input: CreateChatQueryInput): Promise<ChatQuery> {
  const row = await fastify.prisma.chatQuery.create({
    data: { userId, question: input.question, status: 'pending' },
  })

  await chatQueue.add(
    'answer-question',
    { chatQueryId: row.id, userId, question: input.question },
    RETRY_JOB_OPTIONS,
  )

  return toApiChatQuery(row)
}

export async function get(fastify: FastifyInstance, userId: string, id: string): Promise<ChatQuery> {
  const row = await fastify.prisma.chatQuery.findFirst({ where: { id, userId } })
  if (!row) {
    throw new NexusError('CHAT_QUERY_NOT_FOUND', 404, 'Chat query not found')
  }
  return toApiChatQuery(row)
}

// Most-recent-first, capped rather than paginated — same "top-N, no cursor"
// scope call as search-service.ts; a chat history panel shows recent
// conversation, not a fully browsable archive.
const HISTORY_LIMIT = 50

export async function list(fastify: FastifyInstance, userId: string): Promise<ChatQuery[]> {
  const rows = await fastify.prisma.chatQuery.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: HISTORY_LIMIT,
  })
  return rows.map(toApiChatQuery)
}
