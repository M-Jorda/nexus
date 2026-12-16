import { parseEnv } from '../../config/env.js'
import { GeminiError, callGemini } from './gemini-client.js'

// One text, one short HTTP call — generous but bounded so a hung request
// can't stall the embedding queue.
const EMBEDDING_TIMEOUT_MS = 30_000

// gemini-embedding-2 takes the task as a text prefix, not a `taskType`
// parameter (ai.google.dev/gemini-api/docs/embeddings, checked 2026-09-25).
// Notes and dreams are stored as retrieval documents; the chat question is
// embedded as a search query — the documented retrieval pair. Document-vs-
// document comparison (graph edges) stays symmetric.
type EmbeddingPurpose = 'document' | 'query'

function withTaskPrefix(text: string, purpose: EmbeddingPurpose): string {
  return purpose === 'query'
    ? `task: search result | query: ${text}`
    : `title: none | text: ${text}`
}

// ARCH-9 / architecture.md "API ↔ Gemini": called only from embedding-worker.ts
// and rag-service.ts (itself only run by chat-worker.ts) — never from a route.
export async function generateEmbedding(
  text: string,
  purpose: EmbeddingPurpose = 'document',
): Promise<number[]> {
  const env = parseEnv()
  const body = (await callGemini(
    `models/${env.NEXUS_GEMINI_EMBEDDING_MODEL}:embedContent`,
    {
      content: { parts: [{ text: withTaskPrefix(text, purpose) }] },
      // The API renormalises non-default sizes itself for this model.
      outputDimensionality: env.NEXUS_GEMINI_EMBEDDING_DIMS,
    },
    EMBEDDING_TIMEOUT_MS,
  )) as { embedding?: { values?: unknown } }

  const values = body.embedding?.values
  if (
    !Array.isArray(values) ||
    values.length === 0 ||
    !values.every((v) => typeof v === 'number')
  ) {
    throw new GeminiError('bad_response', 'Gemini returned an empty embedding')
  }
  return values as number[]
}
