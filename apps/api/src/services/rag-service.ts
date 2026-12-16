import type { PrismaClient } from '@prisma/client'
import { CHAT_SYSTEM, personalize, type ChatSource } from '@nexus/types'
import { userFirstName } from '../lib/user-name.js'
import { generateEmbedding } from './ai/embedding-service.js'
import { generateChatCompletion } from './ai/llm-chat-service.js'
import { cosineSimilarity } from './graph-service.js'
import {
  HEALTH_WINDOW_DAYS,
  formatHealthContext,
  loadHealthData,
} from './health-context-service.js'

// Only ever invoked from workers/chat-worker.ts (never a route handler —
// ARCH-9 / architecture.md: Gemini calls must not block a request). This
// file itself calls no Gemini endpoint directly; it orchestrates the two
// dedicated caller files (embedding-service.ts, llm-chat-service.ts), the
// retrieval math, and the health summary (health-context-service.ts).
//
// Story 16.1, Mel's choice (2026-09-25): the chat reads notes and health
// data; dreams are left out of it for now (they keep their embeddings for
// the idea graph).

const TOP_K = 8
// Question (query) vs note (document), Gemini embeddings — measured
// 2026-09-25 on Mel's notes: relevant notes 0.77–0.84, unrelated ones
// ≤ 0.64. 0.55 (nomic-era value) would let every note through.
const SIMILARITY_FLOOR = 0.7
const MAX_CONTEXT_CHARS_PER_SOURCE = 800

interface Candidate {
  id: string
  label: string
  text: string
  embedding: number[]
}

async function loadCandidates(prisma: PrismaClient, userId: string): Promise<Candidate[]> {
  const notes = await prisma.note.findMany({
    where: { userId, pendingTranscription: false },
    select: { id: true, content: true, embedding: true },
  })
  return notes
    .filter((note) => note.embedding.length > 0)
    .map((note) => ({
      id: note.id,
      label: note.content.slice(0, 60),
      text: note.content,
      embedding: note.embedding,
    }))
}

// French, "tu", grounded: a private system must not confabulate about its
// owner's own life. FR-41 allows advice and encouragement — but only from
// the numbers and notes actually provided.
// Mel, 2026-10-12: shared with the phone's chat away from the PC (@nexus/types chat-ai.ts).
export const SYSTEM_INSTRUCTION = CHAT_SYSTEM

function buildPrompt(
  question: string,
  sources: Array<Candidate & { score: number }>,
  health: string,
  today: Date,
): string {
  const notes =
    sources.length > 0
      ? sources
          .map(
            (source, index) =>
              `[${index + 1}] ${source.text.slice(0, MAX_CONTEXT_CHARS_PER_SOURCE)}`,
          )
          .join('\n\n')
      : 'Aucune note liée à cette question.'
  return `Date du jour : ${today.toISOString().slice(0, 10)}

Extraits de notes :
${notes}

Données santé (${HEALTH_WINDOW_DAYS} derniers jours) :
${health || 'Aucune donnée santé.'}

Question : ${question}`
}

interface RagResult {
  answer: string
  sources: ChatSource[]
}

export async function answerQuestion(
  prisma: PrismaClient,
  userId: string,
  question: string,
  today = new Date(),
): Promise<RagResult> {
  const [questionEmbedding, candidates, healthData] = await Promise.all([
    generateEmbedding(question, 'query'),
    loadCandidates(prisma, userId),
    loadHealthData(prisma, userId, today),
  ])
  const health = formatHealthContext(healthData)

  const scored = candidates
    .map((candidate) => ({
      ...candidate,
      score: cosineSimilarity(questionEmbedding, candidate.embedding),
    }))
    .filter((candidate) => candidate.score > SIMILARITY_FLOOR)
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP_K)

  if (scored.length === 0 && health.length === 0) {
    return {
      answer:
        "Je n'ai trouvé aucune note liée à cette question, et aucune donnée santé pour y répondre.",
      sources: [],
    }
  }

  const answer = await generateChatCompletion(
    buildPrompt(question, scored, health, today),
    personalize(SYSTEM_INSTRUCTION, await userFirstName(prisma, userId)),
    // Mel, 2026-10-05 — Claude answers (the search stays on Gemini's vectors).
    { claude: 'sonnet' },
  )

  const sources: ChatSource[] = scored.map((candidate) => ({
    id: candidate.id,
    type: 'note',
    label: candidate.label,
    score: candidate.score,
  }))

  return { answer, sources }
}
