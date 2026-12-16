---
title: Sprint Change Proposal — Gemini API instead of Ollama (chat + embeddings)
date: 2026-09-24
status: approved
approved: 2026-09-24 (Mel)
source: conversation with Mel, 2026-09-24 (after Epics 14–15)
mode: batch
---

# Sprint Change Proposal: Replace Ollama with the Gemini API (Epic 16)

## 1. Issue Summary

**Request (Mel, 2026-09-24):** use Google's **Gemini API (free tier)** instead of Ollama. Scope chosen by Mel: **chat + graph** — Gemini generates the chat answers **and** computes the embeddings (idea-graph edges, chat sources). Ollama is no longer needed at all.

**Context / evidence:**
- The API already has a RAG chat (`services/rag-service.ts` → `llm-chat-service.ts`, route `/api/v1/chat`, answers with sources) and an embedding pipeline (`workers/embedding-worker.ts` → `ai/embedding-service.ts`, `nomic-embed-text`) feeding the idea graph (FR-19) and the chat's retrieval.
- Ollama does not answer on Mel's PC (`GET :11434/api/tags` → nothing), so today the graph edges and the chat are very likely not working at all.
- The mobile chat screen exists (`app/chat.tsx`) but is hidden since Epic 15 (DL-V2-19: "chat becomes an Esprit sub-tab once built").

**Privacy — verified 2026-09-24 on ai.google.dev/gemini-api/terms:** "If you're in the European Economic Area, Switzerland, or the United Kingdom, the terms under "How Google uses Your Data" in "Paid Services" apply to all Services, including Google AI Studio and unpaid quota in the Gemini API, even though they are offered free of charge." → for Mel (France) the free tier is **not used to improve Google products and not human-reviewed for that**; data is logged for abuse detection / legal compliance only. **But note and dream content, and chat questions, leave the home network** — a deliberate exception to the PRD's "all data stays local" principle, decided by Mel.

## 2. Impact Analysis

### Epic impact
- **Epic 9 (Idea Graph, done):** the embedding provider changes; edges must be recomputed once (existing vectors are `nomic-embed-text`, 768 dims — incompatible with Gemini's space). Delivered inside Epic 16.
- **Chat (built earlier, hidden in the mobile shell since Epic 15):** its generation backend changes; the mobile screen returns as **Esprit → Chat** (DL-V2-19).
- **New Epic 16 — "IA via Gemini":** 2 stories. No other epic affected.

### Artifact conflicts
- **PRD:** Privacy NFR ("all data stays on local hardware; the only external call is the Ingredient API"), Non-Goal "Not an AI assistant: no conversational chatbot", §6.2 "AI chatbot — V1.5", A-2/A-3, Open Question 2 (Ollama speed on the PC).
- **Architecture:** Cross-cutting "Privacy — no cloud" row; "API ↔ Ollama" boundary (ARCH-9); env vars; `embedding-service.ts` comment; data-flow step 6.
- **Epics:** FR-19 wording and coverage line (Ollama), Epic 9 ACs mention Ollama (historical — annotate, don't rewrite).
- **UX:** none new — DL-V2-19 already places the chat in Esprit.
- **Infrastructure:** `docker-compose.yml` api env (`NEXUS_OLLAMA_*` → `NEXUS_GEMINI_*`), `.env.example`; a **Gemini API key** (secret, only in `.env`, never committed). API container rebuild.

### Technical impact
- Embeddings are `Float[]` columns on `Note` / `Dream` (no fixed dimension, cosine computed in code) → **no migration**; a one-off re-embed of all notes and dreams (live DB today: 5 notes, 2 dreams).
- Free-tier rate limits (per minute / per day, visible in AI Studio) → 429 must be retried with backoff by the BullMQ workers, never surface as a hard failure; the chat shows a clear "limite atteinte, réessaie dans un moment" message.
- Mixed vector sizes during the transition must not produce nonsense: similarity only between vectors of the same length.

## 3. Recommended Approach

**Direct Adjustment — new Epic 16, API first, then mobile.**
- Keep the existing seams: `ai/embedding-service.ts` and `ai/llm-chat-service.ts` keep their signatures (`generateEmbedding(text)`, `generateChatCompletion(prompt)`), only their implementation moves to Gemini — workers, RAG and graph code unchanged.
- Models configurable by env: embeddings `gemini-embedding-2` at **768 dimensions** (same size as today, recommended value, auto-normalised); chat default `gemini-3.5-flash-lite` (cost-effective family, free-tier friendly) — Mel checks free-tier availability in AI Studio and can switch model without code change.
- Rollback path: none needed (Ollama is not running); Ollama code is removed, not kept behind a flag (YAGNI, one user).

**Effort:** Low–medium (2 stories). **Risk:** Low–medium — external dependency and free-tier quotas; mitigated by retries/backoff, clear errors, configurable model.

## 4. Detailed Change Proposals

### 4.1 PRD — `prds/prd-NEXUS-2026-06-18/prd.md`
- **Cross-Cutting NFRs → Privacy:** OLD "All data stays on local hardware. No telemetry, no analytics. The only external network call is to the Ingredient API (product lookups only — no PII transmitted)." → NEW "All data is stored on local hardware. No telemetry, no analytics. External calls: the Ingredient API (product lookups, no PII) and, since 2026-09-24, the **Gemini API** for embeddings and chat answers — Note/Dream content and chat questions are sent to Google, under the Gemini API Paid-Services data terms that apply to the free tier in the EEA (not used to improve Google products). *(Decided by Mel, sprint-change-proposal-2026-09-24-gemini.md.)*"
- **§5 Non-Goals → "Not an AI assistant":** amend to "No proactive suggestions and no pattern detection powered by a language model. A chat over Mel's own notes and dreams (RAG, Gemini) is in scope since 2026-09-24; embeddings power the Idea Graph and the chat's sources."
- **§6.2:** "AI chatbot / conversational interface — V1.5" → "Chat over personal notes (RAG) — delivered in Epic 16 (Gemini); proactive AI suggestions remain V1.5".
- **FR-19 [A-3]:** "embedding model (e.g., nomic-embed-text via Ollama) runs locally on the PC as a background job" → "embedding model (Gemini `gemini-embedding-2`, 768 dims) called by a background job on the PC".
- **§9 A-2 / A-3:** drop "Ollama"; A-3 → Gemini as above. **§8 Open Question 2** (Ollama speed) → resolved (Gemini).

### 4.2 Architecture — `architecture.md`
- Cross-cutting table: "Privacy — no cloud | All AI/ML runs locally (Whisper, Ollama)…" → "Privacy — local storage | Whisper runs locally; embeddings + chat via the Gemini API (EEA paid-services data terms); Open Food Facts for ingredients."
- Boundary "API ↔ Ollama" → "API ↔ Gemini: only `ai/embedding-service.ts` and `ai/llm-chat-service.ts` call Gemini (`generativelanguage.googleapis.com/v1beta`, header `x-goog-api-key`), invoked only from BullMQ workers (embedding-worker, chat-worker) — never from a route handler." Same rule for the anti-pattern list (line "Calling Ollama from route handlers").
- Env: `NEXUS_GEMINI_API_KEY` (required, secret), `NEXUS_GEMINI_CHAT_MODEL` (default `gemini-3.5-flash-lite`), `NEXUS_GEMINI_EMBEDDING_MODEL` (default `gemini-embedding-2`), `NEXUS_GEMINI_EMBEDDING_DIMS` (default 768); `NEXUS_OLLAMA_*` removed.
- Data flow step 6: "embedding-worker calls Gemini → updates `Note.embedding` (768) → compute-graph-edges".

### 4.3 Epics — `epics.md`
- FR-19 inventory line and coverage map: "(nomic-embed-text via Ollama)" → "(Gemini embeddings since Epic 16; Ollama originally)".
- Epic List + detail: **Epic 16: IA via Gemini** — "Mel's chat over his notes and the idea graph run on the Gemini API (free tier) instead of a local Ollama." FRs: FR-19 (provider change), chat (PRD amended).

```
### Story 16.1: API — Gemini for embeddings and chat, re-embed
Replace the Ollama calls in ai/embedding-service.ts (gemini-embedding-2, 768 dims,
task prompt "task: sentence similarity" for documents / "task: question answering"
for the chat question) and ai/llm-chat-service.ts (generateContent with the model
from env, system instruction kept from the current prompt); env/config + compose +
.env.example (NEXUS_GEMINI_*; NEXUS_OLLAMA_* removed); 429 / 5xx → retryable errors
for BullMQ with backoff, 400/403 (bad key) → clear non-retryable error; chat errors
mapped to a French user message; cosine only between same-length vectors; a one-off
re-embed command (all notes and dreams → embedding queue) run once after deploy;
tests with mocked fetch (no network, nexus_test). Rebuild the api container.

### Story 16.2: Mobile — Esprit → Chat
Un-hide the chat as Esprit's 5th sub-tab (DL-V2-19): questions and answers with
their sources (tap → note / dream), v2 look (compose field style input, list rows),
online only with a clear offline message, "limite atteinte" message on quota errors,
"tu" copy. The /chat route stays for deep links.
```

## 5. Implementation Handoff

**Scope: Moderate** — new epic, PRD/architecture/epics amendments, one infrastructure secret.

1. Apply the edits above; `sprint-status.yaml`: `epic-16: backlog`, stories 16.1 / 16.2.
2. **Mel:** create a Gemini API key in Google AI Studio (aistudio.google.com → "Get API key") and put it in the root `.env` as `NEXUS_GEMINI_API_KEY=…` — never in git, never pasted in chat. Check in AI Studio which models the free tier allows (adjust `NEXUS_GEMINI_CHAT_MODEL` if needed).
3. Story 16.1 → rebuild api (`docker compose --env-file .env -f infrastructure/docker-compose.yml up -d --build api`) → run the re-embed once → Story 16.2 (JS only, Metro reload).

**Success criteria:** notes/dreams get Gemini embeddings and the idea graph shows edges again; in Esprit → Chat, Mel asks a question about his notes and gets a French answer with the right sources; quota and offline cases show clear messages; no key in git; tests green on nexus_test.
