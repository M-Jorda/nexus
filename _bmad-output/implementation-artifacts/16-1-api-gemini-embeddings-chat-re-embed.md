# Story 16.1: API — Gemini for embeddings and chat, re-embed

Status: done

## Story

As Mel, I want the idea graph and the chat to run on the Gemini API instead of a local Ollama that no longer answers, so that my notes get linked again and I can ask questions about my notes and my health data.

## Context

- Source: `planning-artifacts/sprint-change-proposal-2026-09-24-gemini.md` (approved), PRD FR-19 / FR-41 (updated 2026-09-25).
- Mel's decisions (2026-09-25): the chat reads **notes + meals, weight, workouts, watch activity**; **dreams are left out of the chat** (they keep their embeddings for the idea graph).
- Key checked live on 2026-09-25: `gemini-3.5-flash-lite` (generateContent) and `gemini-embedding-2` (768 dims) answer on the free tier.
- **Deviation from the proposal (docs checked 2026-09-25, ai.google.dev/gemini-api/docs/embeddings):** `gemini-embedding-2` takes the task as a text prefix, not `taskType`. Documents (notes, dreams) are embedded as `title: none | text: {content}`, the chat question as `task: search result | query: {question}` — the documented retrieval pair, better for the chat than "sentence similarity"; doc↔doc comparison for graph edges stays symmetric. Non-default dimensions are renormalised by the API.

## Acceptance Criteria

1. **Env:** `NEXUS_GEMINI_API_KEY` (required), `NEXUS_GEMINI_CHAT_MODEL` (default `gemini-3.5-flash-lite`), `NEXUS_GEMINI_EMBEDDING_MODEL` (default `gemini-embedding-2`), `NEXUS_GEMINI_EMBEDDING_DIMS` (default 768), `NEXUS_GEMINI_BASE_URL` (default `https://generativelanguage.googleapis.com/v1beta`); `NEXUS_OLLAMA_*` removed from env schema, compose files and `.env.example`; the Oracle compose's `ollama` service removed. The key never appears in logs, errors or git.
2. **Embeddings:** `generateEmbedding(text, purpose)` calls `:embedContent` with header `x-goog-api-key`, the prefix for the purpose (`document` | `query`) and `outputDimensionality`; returns the vector; malformed/empty → error.
3. **Chat:** `generateChatCompletion(prompt, systemInstruction)` calls `:generateContent` with the configured model; returns the trimmed text; empty/blocked answer → error.
4. **Errors:** one `GeminiError` with a `kind` — `quota` (429), `unavailable` (5xx, network, timeout), `auth` (400 API_KEY_INVALID / 401 / 403), `bad_request` (other 4xx), `bad_response`; `quota` and `unavailable` are retryable (BullMQ backoff), the others throw `UnrecoverableError` so no pointless retries. Messages never include the key.
5. **Chat worker:** a ChatQuery stays `pending` while a retryable attempt is being retried; it becomes `failed` on the last attempt or a non-retryable error, with a French user message: quota → "Limite de l'IA atteinte, réessaie dans un moment.", unavailable → "L'IA ne répond pas pour le moment, réessaie plus tard.", auth → "Clé Gemini refusée — vérifie la configuration du serveur.", other → "La réponse n'a pas pu être générée."
6. **RAG:** retrieval over notes only (dreams excluded); plus a compact health context (last 28 days: daily kcal/macros vs targets, weigh-ins, workouts with effort and completed sets, watch steps/sleep) always given to the model. When no note is relevant the model still answers from health data (no early "nothing found" return unless there are neither relevant notes nor health data). System instruction: French, "tu", grounded only in the provided data, says so when it can't answer, may give advice and encouragement based on the real numbers.
7. **Vectors:** `cosineSimilarity` returns 0 for vectors of different lengths (no nonsense between old 768-dim nomic vectors and Gemini ones during the transition).
8. **Re-embed:** `src/scripts/reembed.ts` enqueues a `generate-embeddings` job (with `RETRY_JOB_OPTIONS`) for every note (not pending transcription) and every dream, prints the counts; run once after deploy.
9. **Tests:** unit tests with mocked fetch for both services and the error mapping, plus the health-context builder and the worker status logic; no network; full API suite green on nexus_test; live DB row counts identical before/after the test run.
10. **Deploy:** api container rebuilt, re-embed run, one real chat question answered end-to-end.

## Tasks

- [x] env + compose + .env.example + test-env
- [x] gemini-client (fetch + GeminiError), embedding-service, llm-chat-service
- [x] health-context-service, rag-service rewrite
- [x] chat-worker / embedding-worker error handling; transcription-worker retry options
- [x] cosine length guard
- [x] reembed script
- [x] tests, lint, typecheck
- [x] architecture note (shared client file), rebuild, re-embed, live check

## Dev Agent Record

### File List
- apps/api/src/services/ai/gemini-client.ts (new), gemini-client.test.ts (new), embedding-service.ts, llm-chat-service.ts
- apps/api/src/services/health-context-service.ts (new) + test, rag-service.ts + test (new), graph-service.ts (+ test comment), chat-service.ts (comment)
- apps/api/src/workers/chat-worker.ts + test (new), embedding-worker.ts, transcription-worker.ts, queue-registry.ts
- apps/api/src/scripts/reembed.ts (new), src/config/env.ts, tests/test-env.ts, tests/load-real-env.ts, tests/integration/routes/{chat,graph}.test.ts (comments)
- infrastructure/docker-compose.yml, docker-compose.oracle.yml, scripts/start-oracle.sh, .env.example
- _bmad-output/planning-artifacts/architecture.md

### Completion Notes
- Deployed 2026-09-25: api rebuilt, re-embed run twice (6 notes + 2 dreams, all jobs completed); live chat answered in 1.9 s in French, citing the three Noah notes and the real weigh-ins/meals.
- Thresholds recalibrated on Mel's real notes (Gemini scores run high): chat floor 0.55 → 0.70 (relevant 0.77–0.84, unrelated ≤ 0.64), graph edges 0.75 → 0.80 (same-topic 0.83–0.86). Graph now: the Noah trio linked, one test-noise pair.
- Found and fixed while testing: integration tests shared Redis db 0 with the running api — live workers consumed test jobs and tests `drain(true)`-ed the live queues. Tests now use Redis db 1; BullMQ honours the db index from the URL.
- Review (inline — the review agents hit the session limit): fixed the chat worker retrying the whole Gemini call when only saving the answer failed (question deleted meanwhile).
- Full API suite 402/402 on nexus_test (sequential, `--no-file-parallelism`); live row counts identical before/after.
- Deferred: Neo4j is still shared with graph.test.ts; 33 deleted test users' orphan nodes remain in the live Neo4j (deferred-work.md).
