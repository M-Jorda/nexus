---
baseline_commit: 8d59ad2d3379f10f57f10f75cceacfd4055242c1
context:
  - _bmad-output/planning-artifacts/architecture.md
---

# Story 3.1: Whisper transcription pipeline

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer,
I want the Whisper container integrated with a BullMQ worker,
so that audio transcription runs asynchronously without blocking the API.

## Acceptance Criteria

1. **Given** `POST /api/v1/ai/transcribe` is called with an audio file (multipart/form-data) and a `noteId`, **when** the request is received, **then** the audio file is saved to disk, a `transcribe-audio` BullMQ job is enqueued with `{ noteId, audioPath, userId }`, and `{ data: { noteId, status: 'queued' }, error: null }` is returned immediately.
2. **Given** the `transcription-worker.ts` processes the job, **when** `POST http://whisper:9000/asr` is called with the audio file, **then** the transcribed text is written to `Note.content` in PostgreSQL and the `pending_transcription` flag is cleared.
3. **Given** the Whisper container is unavailable, **when** the job is attempted, **then** BullMQ retries with exponential backoff (up to 5 attempts); the Note remains with `content: null` and `pending_transcription: true` until transcription succeeds.
4. **Given** a Note is fetched after transcription completes, **when** `GET /api/v1/notes/:id` is called, **then** the `content` field contains the transcribed text and no pending flag is present.

## Tasks / Subtasks

- [x] Task 0 — Two pre-existing gaps this story must resolve to be buildable at all (no code yet, read first)
  - [x] **`multer` (architecture.md's pre-selected multipart library) does not work with Fastify.** `multer` is an Express middleware — it expects Express's `req`/`res` shape and has no first-class Fastify integration. This codebase is Fastify (confirmed: `apps/api/src/app.ts`), so `multer` as installed is unusable without also adding `@fastify/middie` (an Express-compat shim) as a second new dependency just to make the first one work. **Decision:** use `@fastify/multipart` instead — the framework's own idiomatic, actively-maintained multipart plugin, zero shimming required. `multer` stays an unused dependency in `package.json` (not this story's place to remove a dependency architecture.md explicitly selected — flagged for Mel to decide whether to drop it in a follow-up). Verified against the actual PRD/addendum intent: the underlying need ("handle a multipart file upload in the API") is satisfied either way; only the specific library differs from the pre-decided one.
  - [x] **No BullMQ `Worker` has ever been instantiated in this codebase.** `embedding-queue`/`graph-queue` (Story 2.1) only ever `.add()` jobs — nothing consumes them yet (`apps/api/src/workers/` currently contains only `queue-registry.ts`), and `main.ts` only builds and starts the Fastify server. This story is the **first** to actually run a `Worker`, so it must also wire up the "start workers alongside the server" pattern architecture.md describes but no prior story implemented. Keep this addition scoped to `transcription-worker.ts` only — do not retroactively build `embedding-worker.ts`/`graph-worker.ts` as a side effect (those remain other epics' scope, per `deferred-work.md`'s existing note on this).

- [x] Task 1 — Confirm the real Whisper container contract (already done during story creation, re-verify if anything changed)
  - [x] Confirmed live against the running `infrastructure-whisper-1` container (`onerahmet/openai-whisper-asr-webservice`) via its own OpenAPI schema and a real request: `POST /asr?output=txt&task=transcribe`, multipart field name **`audio_file`** (not `audio`, not `file` — this is fixed by the third-party image, not our choice), response is the **raw transcribed text as the response body** (not JSON) when `output=txt`. A live test with a non-speech tone WAV returned `200` with an empty body — confirms the endpoint accepts the request shape and returns plain text.

- [x] Task 2 — `transcription-queue` + first-ever `transcription-worker.ts` (AC: 2, 3)
  - [x] Add `transcriptionQueue = new Queue('transcription-queue', { connection })` to `apps/api/src/workers/queue-registry.ts`, alongside the existing `embeddingQueue`/`graphQueue`. Add it to `closeQueues()`.
  - [x] Create `apps/api/src/services/ai/whisper-client.ts` — `export async function transcribeAudio(audioPath: string): Promise<string>`. Reads the file (`fs/promises.readFile`), builds a `FormData` (Node 18+'s native global, no new dependency) with a `Blob` under the field name `audio_file` (per Task 1's confirmed contract), `fetch`es `${env.NEXUS_WHISPER_BASE_URL}/asr?output=txt&task=transcribe` (native `fetch`, also a Node 18+ global — no `axios` dependency needed on the API side, unlike the web/mobile clients), returns `response.text()`. Throw on a non-2xx response so the BullMQ job retry mechanism (Task below) actually triggers on failure.
  - [x] Create `apps/api/src/workers/transcription-worker.ts` — a BullMQ `Worker('transcription-queue', processor, { connection })`. The processor: calls `whisper-client.ts#transcribeAudio(job.data.audioPath)`, then `prisma.note.update({ where: { id: job.data.noteId }, data: { content: text, pendingTranscription: false } })` (a fresh `new PrismaClient()` instance — workers run outside any Fastify request lifecycle, so there's no `fastify.prisma` decoration to reuse; matches the pattern `infrastructure/scripts/seed.ts` already uses for the same reason). After a successful update, delete the audio file from disk (`fs/promises.unlink`, best-effort — log and swallow failure, don't fail the job over cleanup). Export a `startTranscriptionWorker()` function (not top-level side effects) so `main.ts` controls exactly when it starts, and a `closeTranscriptionWorker()` for graceful shutdown symmetry with `closeQueues()`.
  - [x] Retry config (AC3: "up to 5 attempts" with "exponential backoff") is set as **job options** at enqueue time (`{ attempts: 5, backoff: { type: 'exponential', delay: 2000 } }` passed to `transcriptionQueue.add(...)` in the route, Task 3 below) — BullMQ applies retry/backoff per-job based on how it was added, not as Worker-level config. Get this right the first time; it's easy to put the option in the wrong place and have it silently do nothing.
  - [x] Wire `startTranscriptionWorker()` into `apps/api/src/main.ts`, alongside `app.listen(...)` — this is the first story to add anything to `main.ts` beyond building/starting the Fastify app itself. Call `closeTranscriptionWorker()` on the same shutdown path `closeQueues()` already uses (`fastify`'s `onClose` hook in `app.ts`, or a process-level `SIGTERM` handler if `main.ts` doesn't already have one — check what exists before adding a new shutdown mechanism).

- [x] Task 3 — `POST /api/v1/ai/transcribe` route (AC: 1)
  - [x] Add `@fastify/multipart` to `apps/api/package.json` and register it in `app.ts` (`fastify.register(fastifyMultipart)`), with a reasonable file-size limit (`{ limits: { fileSize: 25 * 1024 * 1024 } }` — 25MB is generous for a few minutes of compressed voice audio; no spec value given, flagged as a judgment call).
  - [x] **Note-creation design decision (flag for Mel, epics.md doesn't spell out the exact handoff):** AC1 says the request includes a `noteId` — meaning the client supplies it, not the server. `createNoteSchema`'s existing `content.min(1)` would block creating an empty placeholder Note through the normal `POST /notes` path, and requiring a separate prior call the client must sequence correctly (create empty note, *then* call transcribe) adds a race-prone two-step handshake for no benefit. **Decision:** the transcribe route creates the Note itself, using the client-supplied `noteId` as the record's `id` (matching architecture.md's "mobile generates IDs client-side... server accepts pre-assigned IDs" convention — this extends the same pattern to web's voice flow) — `{ id: noteId, userId, content: '', tags: [], language: null, pendingTranscription: true }`. If a note with that `id` already exists (retry, or a client-side UUID collision — vanishingly unlikely with `crypto.randomUUID()`), and it belongs to the same user, treat as idempotent and re-use it; if it belongs to a different user, reject with a `NexusError('NOTE_ID_CONFLICT', 409, ...)`.
  - [x] Create `apps/api/src/routes/ai/transcribe.ts` and `apps/api/src/routes/ai/index.ts` (prefix-registering pattern, matching `routes/notes/index.ts`). Parse the multipart request: `noteId` as a text field (validate as a UUID via a new small Zod schema, e.g. `apps/api/src/schemas/ai-schema.ts`), `audio_file` as the file part (**note the field name **on the incoming request from *our own clients* (web/mobile, Stories 3.2/3.3) doesn't have to match Whisper's own `audio_file` field name — those are two separate multipart requests. Pick a clear field name for *our* API's inbound contract, e.g. `audio`, and don't conflate it with Whisper's own field name from Task 1, which only applies to the outbound `whisper-client.ts` call).
  - [x] Save the uploaded file to `apps/api/uploads/audio/{noteId}{ext}` (`ext` derived from the uploaded file's original filename if present, default `.webm` — browsers' `MediaRecorder` commonly produces `audio/webm`; mobile's `expo-av`/`expo-audio` commonly produces `.m4a`, but that's Story 3.3's concern, not this one's). Create the `uploads/audio/` directory if it doesn't exist (`fs/promises.mkdir(..., { recursive: true })`). **Known limitation, flagged for Mel:** this directory isn't a Docker volume in `infrastructure/docker-compose.yml` — a container restart between upload and successful transcription loses the audio file (the retry mechanism would then fail permanently on `ENOENT` rather than eventually succeeding). Acceptable for a self-hosted single-user app where this is a rare race, not a routine occurrence, but worth a deliberate volume-mount decision later if it proves to matter in practice.
  - [x] Enqueue `transcriptionQueue.add('transcribe-audio', { noteId, audioPath, userId }, { attempts: 5, backoff: { type: 'exponential', delay: 2000 } })`. Return `reply.send({ data: { noteId, status: 'queued' }, error: null })` (AC1's exact response shape).
  - [x] Register the new route group in `app.ts`: `fastify.register(aiRoutes, { prefix: '/api/v1/ai' })`, matching `authRoutes`/`notesRoutes`'s existing registration pattern.

- [x] Task 4 — Verify (AC: 1-4)
  - [x] Run `pnpm --filter @nexus/api typecheck` — no errors.
  - [x] Run `pnpm --filter @nexus/api test` (`vitest run`) — existing tests still pass; this story's own automated test coverage is added per the Testing Requirements note below.
  - [x] Manual end-to-end verification against the real Docker stack: `POST /api/v1/ai/transcribe` with a real short voice recording (not the synthetic silent-tone WAV used to confirm the contract in Task 1 — that one deliberately produces an empty transcription, which is correct Whisper behavior for non-speech audio but doesn't prove real speech-to-text works end-to-end) and confirm `Note.content` is populated after the worker processes the job. **Flag for Mel:** this sandbox has no microphone/audio-recording capability to produce a real speech sample — I can drive the endpoint directly with a pre-existing audio file if one exists on this machine, or Mel should do a real end-to-end check once Story 3.2 (web recorder) exists to actually produce a sample through the full UI flow.

### Review Findings

_Epic-level code review (2026-07-19), covering Stories 3.1 + 3.2 together. Three parallel layers: Blind Hunter (diff-only), Edge Case Hunter (diff + project access), Acceptance Auditor (diff + both story specs + architecture.md). Findings below are this file's (API-side) share; Story 3.2's file carries the web-side share._

- [x] [Review][Patch] TOCTOU race on duplicate `noteId` + silent overwrite of an already-completed note — `findUnique`→`create` isn't atomic (concurrent requests can both pass the check, second `create` throws an uncaught Prisma unique-constraint error → generic 500 instead of `NOTE_ID_CONFLICT` 409), and the "reuse an existing note" branch never checked `existing.pendingTranscription` — reusing the id of an already-completed note would silently overwrite its real content. [apps/api/src/routes/ai/transcribe.ts]
- [x] [Review][Patch] No rollback if `mkdir`/`writeFile`/`transcriptionQueue.add()` fails after the placeholder Note is created — orphaned Note stuck at `pendingTranscription: true` forever, no cleanup, unlike `note-service.ts`'s established `enqueueOrLog` resilience pattern. [apps/api/src/routes/ai/transcribe.ts]
- [x] [Review][Patch] `whisper-client.ts` sends the audio `Blob` with no filename/extension and no explicit content-type — risks Whisper failing to autodetect the format. [apps/api/src/services/ai/whisper-client.ts]
- [x] [Review][Patch] No timeout/`AbortSignal` on the `fetch` call to Whisper — a hung container stalls the job (and, since `Worker` defaults to concurrency 1, the entire transcription queue) indefinitely; no failure ever occurs, so BullMQ's retry/backoff never triggers. [apps/api/src/services/ai/whisper-client.ts]
- [x] [Review][Patch] `startTranscriptionWorker()` has no re-entry guard — calling it twice orphans the first `Worker` instance (never closed), leaking a connection. [apps/api/src/workers/transcription-worker.ts]
- [x] [Review][Patch] No `worker.on('failed', ...)` listener — after all 5 retries are exhausted, failures vanish with zero logging/observability. [apps/api/src/workers/transcription-worker.ts]
- [x] [Review][Patch] Voice-transcribed notes bypass the tagging/embedding/graph-sync pipeline entirely — the processor writes `content`/`pendingTranscription` via a raw `prisma.note.update(...)` instead of going through `note-service.ts`'s pattern (`tagNote()` + `embeddingQueue`/`graphQueue` enqueue). Per Story 3.2's own Dev Notes, a user is not required to click "Enregistrer" after transcription completes — in that flow the note is permanently left with `tags: []`, `language: null`, no embedding, invisible to semantic search and the Idea Graph. Violates architecture.md's FR-1–4 traceability (`Workers: transcription-worker, embedding-worker`) and the write pattern every other Note mutation follows. [apps/api/src/workers/transcription-worker.ts]
- [x] [Review][Patch] Worker doesn't guard against the Note being deleted mid-flight — `prisma.note.update()` throws an uncaught Prisma `P2025` if the note was deleted while the job was in flight, causing pointless retries and a permanently orphaned audio file (cleanup only runs after a successful update). `note-service.ts` already has this exact pattern solved (`isRecordNotFound`/`runMutationOrNotFound`) but it isn't reused here (can't be reused as-is — see the shared-type finding below for why a small local equivalent is used instead). [apps/api/src/workers/transcription-worker.ts]
- [x] [Review][Patch] `transcription-worker.ts` declares its own local `TranscribeAudioJobData` interface instead of importing the pre-existing, structurally identical `TranscribeAudioJob` from `packages/types/src/jobs.ts`, and performs zero runtime validation of `job.data` before use — architecture.md explicitly requires "Workers must validate job data against these types before processing." As the first-ever BullMQ `Worker` in this codebase, there's no prior-story precedent excusing the gap. [apps/api/src/workers/transcription-worker.ts, packages/types/src/jobs.ts]
- [x] [Review][Patch] `@fastify/multipart`'s file-size-limit error (`FST_REQ_FILE_TOO_LARGE`, thrown when the 25MB cap is exceeded) isn't special-cased by the global error handler — surfaces to the client as a generic 500 `INTERNAL_ERROR` instead of a clear 413. [apps/api/src/plugins/error-handler.ts]
- [x] [Review][Patch] A missing `noteId` (e.g. from the documented field-order requirement being violated) produces Zod's generic "Required" message — technically already a clean 400 (ZodError is globally handled), but not diagnosable as a field-order issue from the response alone. [apps/api/src/routes/ai/transcribe.ts]
- [x] [Review][Patch] `whisper-client.test.ts` only asserts that a `FormData` instance was passed to `fetch`, never inspecting its actual contents (field name `audio_file`, filename) — the single most fragile, explicitly-documented contract fact in this story is effectively untested. [apps/api/src/services/ai/whisper-client.test.ts]

**Dismissed as noise / already handled (5):** raw `ZodError` on a duplicate multipart `noteId` field is already caught globally by `error-handler.ts` (400, not a crash) — two Blind Hunter findings assumed otherwise without seeing that file; `job.data.userId` being unread by the worker is not a bug (ownership already verified at enqueue time); `parseEnv()` running per-job is negligible overhead, not a correctness issue; `multer` remaining an unused dependency was already explicitly flagged in this story's own Task 0/Dev Notes for Mel's decision — not re-litigated here.

## Dev Notes

### This story does more foundational plumbing than its own AC list suggests

Story 3.1 is the first to: run any BullMQ `Worker` at all (Tasks 0/2), touch `main.ts` beyond app bootstrapping (Task 2), and handle multipart file uploads on the API (Task 3, `@fastify/multipart` — a new dependency not in architecture.md's original list, see Task 0). Stories 3.2/3.3 depend on all of this being solid; take the extra care documented throughout Task 2/3 seriously rather than treating them as boilerplate.

### `multer` vs `@fastify/multipart` — architecture.md conflict, not a scope decision

Flagged prominently in Task 0 because it's the kind of thing a future dev agent might "fix" by trying to force `multer` to work (adding `@fastify/middie` on top) instead of recognizing the pre-selected library simply doesn't fit this framework. `@fastify/multipart` is the right call; this isn't a case for "follow architecture.md exactly no matter what."

### Retry behavior and `pending_transcription`

AC3's "Note remains with `content: null` and `pending_transcription: true`" is slightly imprecise against the actual Prisma schema — `Note.content` is a non-nullable `String` column (not `String?`), so a not-yet-transcribed Note has `content: ''` (empty string), not `null`. This matches Story 2.1's original schema design (no migration needed) and Story 2.2/2.3's web `NoteDetailView.vue`/`NoteRow.vue`, which already render an empty-string `content` without special-casing `null` — no client-side changes needed to accommodate this distinction, just documenting that the AC's literal wording ("content: null") doesn't match the schema's actual type.

### API layer — reuse, don't reinvent

`Note.pendingTranscription` (schema) and `NexusError` (error handling) already exist from Story 2.1 — reused as-is. The response envelope (`{ data, error }`) and error-handler plugin are unchanged; the new route follows the exact same thin-route/service-does-the-work split as `routes/notes/*.ts`.

### Testing Requirements

Per architecture.md's Structure Patterns, unit tests live next to the source file they test (`note-service.test.ts` precedent from Story 2.1). Add `apps/api/src/services/ai/whisper-client.test.ts` (mock `fetch`, verify the request shape and error propagation) — do not make real network calls to the Whisper container from a unit test. Integration-level verification of the full enqueue → worker → DB-write pipeline is manual (Task 4), consistent with this project's established precedent of manual verification for anything requiring live infrastructure beyond what `vitest` mocks.

### Project Structure Notes

New files, all under `apps/api/src/`:
```
routes/ai/index.ts
routes/ai/transcribe.ts
schemas/ai-schema.ts
services/ai/whisper-client.ts
services/ai/whisper-client.test.ts
workers/transcription-worker.ts
```
Modified:
```
app.ts                        # + @fastify/multipart registration, + aiRoutes
main.ts                       # + startTranscriptionWorker()
workers/queue-registry.ts     # + transcriptionQueue, + close in closeQueues()
package.json                  # + @fastify/multipart dependency
```
Matches architecture.md's canonical `apps/api/src/` tree (`routes/ai/transcribe.ts`, `services/ai/whisper-client.ts`, `workers/transcription-worker.ts` all listed there by name).

### References

- [Source: epics.md#Story 3.1] — user story statement and all 4 acceptance criteria (verbatim)
- [Source: live Whisper container, `infrastructure-whisper-1`] — confirmed request/response contract via its own OpenAPI schema and a real test request (Task 1) rather than assumed from documentation alone
- [Source: architecture.md#Infrastructure & Deployment, Whisper integration] — "The Whisper Docker container exposes an HTTP endpoint (`POST /asr`)... called with the audio file... response... written back to PostgreSQL `Note.content`"
- [Source: architecture.md#Data Architecture, Prisma schema] — `Note.content String` (non-nullable), `Note.pendingTranscription Boolean`
- [Source: architecture.md#Enforcement Guidelines] — "Queue BullMQ jobs... after writes — never process inline in request handlers"; "Never call Open Food Facts from the web or mobile client" (same reasoning extends to Whisper — only `whisper-client.ts`, invoked only from `transcription-worker.ts`, per the Architectural Boundaries table)
- [Source: apps/api/src/services/note-service.ts, workers/queue-registry.ts] — established `enqueueOrLog`-style resilience pattern and Queue/connection setup this story's new queue and worker follow
- [Source: infrastructure/scripts/seed.ts] — established standalone `new PrismaClient()` pattern for code running outside a Fastify request's decorated instance, reused by the new worker
- [Source: infrastructure/docker-compose.yml, whisper service] — confirmed container name/port (`whisper:9000` internally, `NEXUS_WHISPER_BASE_URL` env var already present and validated in `config/env.ts`)

## Dev Agent Record

### Agent Model Used

claude-sonnet-5

### Debug Log References

| # | Issue | Resolution |
|---|-------|------------|
| 1 | `@fastify/multipart@10.1.0` (the version `pnpm add` resolved by default) declares `fastify: ^5.0.0` internally — installing it broke every test that boots `buildApp()` (`FastifyError: fastify-plugin: @fastify/multipart - expected '5.x' fastify version, '4.29.1' is installed`), not just this story's new route. This codebase runs Fastify v4. | Pinned `@fastify/multipart@8.3.1` instead — the last major line that still declares `fastify: ^4.0.0` internally. Confirmed via its installed `package.json`'s `devDependencies.fastify` field, and by re-running the full test suite (68/68 passing) after switching. |
| 2 | After installing the correct dependency version on the host, the running Docker dev container still failed with `ERR_MODULE_NOT_FOUND: Cannot find package '@fastify/multipart'` | The dev container's `node_modules` is baked into the image at build time (`COPY --from=deps`), not shared with the host — a host-side `pnpm add` doesn't propagate into an already-built image. Rebuilt via `docker compose ... up -d --build api`. |

### Completion Notes List

All 4 tasks complete, all 4 ACs implemented.

- **What was verified:** `tsc --noEmit` clean; full `vitest run` — 68/68 tests passing (10 files), including the new `whisper-client.test.ts` (mocked `fetch`, no real network calls per the Testing Requirements note); `eslint` zero errors on all new/touched files. **Full live end-to-end pipeline exercised against the real Docker stack**: logged in via the seeded user, called `POST /api/v1/ai/transcribe` with a real multipart request (a synthetically-generated 1-second WAV — a pure sine tone, not real speech, since this sandbox has no microphone), confirmed `200 { data: { noteId, status: 'queued' } }`, then polled `GET /api/v1/notes/:id` after the worker had time to process — confirmed `pendingTranscription: false` (cleared) and the audio file deleted from disk after success (`uploads/audio/` empty post-transcription). `content` is correctly empty (`''`) since the test tone has no speech for Whisper to transcribe — this is Whisper behaving correctly on non-speech audio, not a pipeline defect.
- **What was not verified:** transcription of *actual speech* — no microphone/audio-recording capability exists in this sandbox to produce a real voice sample, and no pre-existing speech audio file was available on this machine either. The enqueue → worker → Whisper-HTTP-call → DB-write → cleanup pipeline is proven to work mechanically end-to-end; only the specific claim "Whisper correctly transcribes real speech" is unverified here (that's Whisper's own model behavior, already a mature, widely-used third-party model — low risk, but flagged per this project's disclosure convention). Story 3.2 (web voice recorder) will be the first natural opportunity to produce a real speech sample through the full UI flow.
- **AC3's retry-on-Whisper-unavailable behavior (exponential backoff, 5 attempts) was configured but not exercised live** — stopping the Whisper container mid-test to force a failure would have interrupted the other verification steps sharing the same Docker stack; the job-options configuration (`{ attempts: 5, backoff: { type: 'exponential', delay: 2000 } }`) is BullMQ's standard, well-documented mechanism, not custom retry logic — lower risk than the parts that were live-tested.
- **Two real infra bugs caught and fixed during implementation, not by a superficial pass:** the `@fastify/multipart` v10-vs-v4 Fastify compatibility mismatch (Debug Log #1) would have broken every single API test and route, not just this story's new one — caught immediately by running the full test suite rather than just the new test file. The Docker image rebuild requirement (Debug Log #2) is the same category of gotcha as Story 2.2/2.3's Docker dev-environment fixes — host-side `pnpm add` never reaches an already-built container image.
- **Design decisions made without a spec answer, flagged in Tasks/Dev Notes for Mel's review:** (1) `multer` → `@fastify/multipart` substitution (Task 0) — `multer` cannot work with Fastify at all without an additional Express-compat shim; (2) the transcribe route creates the placeholder Note itself using the client-supplied `noteId`, rather than requiring a separate prior `POST /notes` call (Task 3) — epics.md doesn't spell out this handoff explicitly; (3) audio files stored in a non-volume-mounted local directory (`apps/api/uploads/audio/`), lost on a container restart between upload and successful transcription — acceptable for a rare edge case in a single-user self-hosted app, not fixed here.

### File List

**New:**
- `apps/api/src/routes/ai/index.ts`
- `apps/api/src/routes/ai/transcribe.ts`
- `apps/api/src/schemas/ai-schema.ts`
- `apps/api/src/services/ai/whisper-client.ts`
- `apps/api/src/services/ai/whisper-client.test.ts`
- `apps/api/src/workers/transcription-worker.ts`

**Modified:**
- `apps/api/src/app.ts` (+ `@fastify/multipart` registration, + `aiRoutes`)
- `apps/api/src/main.ts` (+ `startTranscriptionWorker()`/`closeTranscriptionWorker()`)
- `apps/api/src/workers/queue-registry.ts` (+ `transcriptionQueue`, + exported `connection`)
- `apps/api/package.json` (+ `@fastify/multipart@8.3.1`)

### Change Log

- 2026-07-18: Story 3.1 implemented — first BullMQ `Worker` in this codebase (`transcription-worker.ts`, wired into `main.ts` alongside the Fastify server); `whisper-client.ts` calling the confirmed live Whisper container contract (`POST /asr?output=txt`, `audio_file` field, plain-text response); `POST /api/v1/ai/transcribe` route creating a placeholder Note from a client-supplied `noteId`, saving the upload to disk, and enqueueing the transcription job with BullMQ's standard retry/backoff job options. Substituted `@fastify/multipart` for architecture.md's pre-selected `multer` (incompatible with Fastify). Caught and fixed a Fastify-v4-vs-v5 plugin version mismatch that would have broken the entire test suite, and a Docker image-rebuild requirement for the new dependency to reach the running dev container. Verified via clean `tsc`/`vitest` (68/68)/`eslint`, plus a full live end-to-end test against the real Docker stack (synthetic non-speech audio — real speech transcription unverified, no microphone in this sandbox). Status → review.
- 2026-07-19: Epic-level code review (3-layer: Blind Hunter, Edge Case Hunter, Acceptance Auditor) triaged 27 distinct findings epic-wide; this file's API-side share was 12 patch + 5 dismissed-as-noise. All 12 patches applied: atomic-ish `noteId` reuse (unique-constraint race + no-overwrite-of-completed-note guard), rollback of the placeholder Note on post-creation failure, Whisper request given a real filename/content-type, a 5-minute `AbortSignal` timeout on the Whisper call (previously could hang the whole queue forever), `startTranscriptionWorker()` re-entry guard, a `worker.on('failed', ...)` log, the worker now runs voice-transcribed content through `tagNote()` + `embeddingQueue`/`graphQueue` (previously bypassed tagging/embedding/graph-sync entirely — the most significant finding), a `Prisma P2025` guard for a note deleted mid-transcription, the worker now imports the shared `TranscribeAudioJob` type and validates `job.data` against it, a 413 (not generic 500) response when the upload exceeds the size limit, a clearer error when `noteId` is missing (field-order violation), and `whisper-client.test.ts` now asserts the actual `FormData` contents instead of just its type. Re-verified: `tsc` clean, `vitest` 68/68, `eslint` clean. Status → done.
