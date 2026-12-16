# Epic 16: IA via Gemini

Added 2026-09-24 via correct-course (sprint-change-proposal-2026-09-24-gemini.md, approved by Mel). Gemini replaces Ollama for both embeddings and chat answers; Ollama code is removed. Epic 9's ACs still mention Ollama — historical, not rewritten. Mel puts `NEXUS_GEMINI_API_KEY` in the root `.env` (never in git).

## Story 16.1: API — Gemini for embeddings and chat, re-embed
Replace the Ollama calls in ai/embedding-service.ts (gemini-embedding-2, 768 dims,
task prompt "task: sentence similarity" for documents / "task: question answering"
for the chat question) and ai/llm-chat-service.ts (generateContent with the model
from env, system instruction kept from the current prompt); env/config + compose +
.env.example (NEXUS_GEMINI_*; NEXUS_OLLAMA_* removed); 429 / 5xx → retryable errors
for BullMQ with backoff, 400/403 (bad key) → clear non-retryable error; chat errors
mapped to a French user message; cosine only between same-length vectors; a one-off
re-embed command (all notes and dreams → embedding queue) run once after deploy;
tests with mocked fetch (no network, nexus_test). Rebuild the api container.

## Story 16.2: Mobile — Esprit → Chat
Un-hide the chat as Esprit's 5th sub-tab (DL-V2-19): questions and answers with
their sources (tap → note / dream), v2 look (compose field style input, list rows),
online only with a clear offline message, "limite atteinte" message on quota errors,
"tu" copy. The /chat route stays for deep links.

Full Given/When/Then acceptance criteria are produced by `bmad-create-story` for each story.
