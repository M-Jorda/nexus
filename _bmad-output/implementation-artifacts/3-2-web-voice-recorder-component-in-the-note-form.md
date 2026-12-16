---
baseline_commit: 8d59ad2d3379f10f57f10f75cceacfd4055242c1
context:
  - _bmad-output/planning-artifacts/architecture.md
---

# Story 3.2: Web — Voice recorder component in the note form

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As Mel,
I want to dictate a voice note on the web with a visible recording indicator,
so that I can capture thoughts by speaking without switching to another tool.

## Acceptance Criteria

1. **Given** the note creation form (Quick Capture or Notes view), **when** the mic button is clicked, **then** recording starts immediately (no hold-to-record) and an animated waveform with the label "Recording…" appears in the text area.
2. **Given** recording is in progress, when the mic button is clicked again, **then** recording stops, the audio is submitted to `POST /api/v1/ai/transcribe`, and the note form shows "Transcription pending…" in the content area.
3. **Given** transcription completes (TanStack Query polling `GET /api/v1/notes/:id` every 3s while pending), **when** the transcribed text is available, **then** it replaces the "Transcription pending…" label in the form.
4. **Given** a transcription error occurs, when the polling detects a failed state, **then** an inline error message is shown: "Transcription failed. You can type the content manually."

## Tasks / Subtasks

- [x] Task 0 — Two pre-existing gaps this story must resolve to be buildable at all (no code yet, read first)
  - [x] **AC4 has no backend signal to detect.** Read `apps/api/src/workers/transcription-worker.ts` (Story 3.1): on success it sets `content` + `pendingTranscription: false`. On failure, after BullMQ exhausts its 5 retry attempts, **nothing updates the Note at all** — it silently stays `pendingTranscription: true` forever, indistinguishable from "still processing" via `GET /api/v1/notes/:id`. There is no job-status endpoint and no `noteId`-indexed way to query BullMQ job state from the web client. **Decision:** do not add a backend job-status endpoint (out of scope — Story 3.1 is in review, not to be reopened for this). Instead, detect failure **client-side by timeout**: BullMQ's configured backoff (`{ attempts: 5, backoff: { type: 'exponential', delay: 2000 } }`) sums to at most ~62s of retry delay (2000×(1+2+4+8+16)) before Whisper even needs to respond; poll for up to **90 seconds** of wall-clock time from when polling starts, and if `pendingTranscription` is still `true` when the deadline passes, stop polling and show AC4's error message locally. This is a judgment call (no spec value given) — flagged for Mel to reconsider if 90s proves too short/long in practice.
  - [x] **The `/api/v1/ai/transcribe` route has an undocumented field-order requirement.** Read `apps/api/src/routes/ai/transcribe.ts` (Story 3.1) closely: it calls `req.file()` (grabs the first file part in the multipart stream) and reads `data.fields.noteId` — but Fastify's multipart parser (`busboy` under the hood) only guarantees `data.fields` is populated for **fields that arrived before the file part**. The route file has a comment flagging this exact constraint. **This means the client's `FormData` must `.append('noteId', ...)` before `.append('audio', blob)`** — reversing the order silently breaks the request (server reads `noteId` as `undefined`, 400s). This is easy to get backwards; get it right the first time.

- [x] Task 1 — `VoiceRecorder.vue` component (AC: 1, 2)
  - [x] Create `apps/web/src/components/capture/VoiceRecorder.vue`. Uses the native `MediaRecorder` Web API (no new dependency — supported in all evergreen browsers, matches this project's Node-native-API precedent from `whisper-client.ts` using native `fetch`/`FormData`). On mount, does **not** request mic access yet (permission prompt should only appear on the user's explicit first click, not on page load — matches standard browser UX expectations, no spec value given but low-risk default).
  - [x] `startRecording()`: calls `navigator.mediaDevices.getUserMedia({ audio: true })`. If the promise rejects (permission denied, no mic device), emit an inline error ("Microphone inaccessible.") and do not enter recording state — do not let the component get stuck. On success, construct `new MediaRecorder(stream, { mimeType })`, picking the first supported type from `['audio/webm;codecs=opus', 'audio/webm']` via `MediaRecorder.isTypeSupported()` (matches `apps/api/src/routes/ai/transcribe.ts`'s `DEFAULT_EXT = '.webm'` assumption from Story 3.1 — keep the produced format consistent with what the API already expects). Collect chunks via the `dataavailable` event into an array; start with `recorder.start()`.
  - [x] `stopRecording()`: calls `recorder.stop()`, and on the `stop` event, assembles the collected chunks into a single `Blob` (`type: mimeType`), stops all tracks on the `MediaStream` (`stream.getTracks().forEach(t => t.stop())` — releasing the mic indicator in the browser tab is required, not optional; leaving tracks open after stopping keeps the OS-level recording indicator active), and emits the blob via a component event (`recorded: [blob: Blob]`) for the parent (`NoteForm.vue`) to submit.
  - [x] Visual state while recording (AC1): an animated waveform + "Recording…" label replacing the textarea's normal content area. A full audio-reactive waveform (e.g., analyzing `AnalyserNode` frequency data) is more than this AC requires ("an animated waveform" — no spec detail on whether it must be audio-reactive); **decision:** a simple CSS `animate-pulse` bar group (3-5 bars of varying static heights, matching the existing `animate-pulse` convention already used in `SkeletonRow.vue` for loading states) is sufficient and keeps this story's scope to recording logic, not audio visualization DSP. Flagged for Mel if a "real" reactive waveform is expected later.
  - [x] The mic button itself: a toggle button (aria-pressed reflecting recording state, `aria-label` "Démarrer l'enregistrement" / "Arrêter l'enregistrement" depending on state) — no hold-to-record behavior per AC1 ("no hold-to-record"), a plain click toggles state.

- [x] Task 2 — Wire `VoiceRecorder.vue` into `NoteForm.vue` (AC: 1, 2, 3, 4)
  - [x] Read `apps/web/src/components/notes/NoteForm.vue` (Story 2.3) completely before touching it — it currently handles both create (`!props.note`) and edit (`props.note` set) in one component via `useCreateNote`/`useUpdateNote`. **Scope decision:** voice recording only applies to the create path, matching AC1's "note creation form" wording exactly — render the mic button only when `!props.note`. Editing an existing note's content by voice is out of scope (no AC covers it).
  - [x] Add local state: `recordingPhase: 'idle' | 'recording' | 'pending' | 'error'` (a single discriminated field, not several booleans — the four AC states are mutually exclusive, so one field is more constrained/correct than juggling `isRecording`/`isPending`/`hasError` separately). `idle` shows the normal textarea; `recording` shows `VoiceRecorder.vue`'s waveform UI; `pending` shows a disabled/readonly content area with the literal text "Transcription pending…"; `error` shows the textarea (re-enabled for manual typing per AC4's own text) plus the inline error message below it, same `text-danger` style class already used for `errorMessage` in this file.
  - [x] On `VoiceRecorder`'s `recorded` event (blob available): generate `const noteId = crypto.randomUUID()` (native browser API, no dependency — matches Story 3.1 Dev Notes' "client-supplied `noteId`" convention already established server-side for this exact route), build `FormData` — **append `noteId` first, then the blob** (Task 0's field-order constraint) as `formData.append('audio', blob, 'recording.webm')` — and POST via a new API function (Task 3). Set `recordingPhase = 'pending'` immediately (optimistic — AC2 says the form shows "Transcription pending…" as soon as the audio is submitted, not after the POST resolves... but the POST is fire-and-forget-fast per Story 3.1 AC1 ("returned immediately"), so awaiting it before flipping state is imperceptible in practice and safer: don't show "pending" if the POST itself fails, e.g. network error). Set `recordingPhase = 'error'` if the POST rejects.
  - [x] Start polling once `noteId` exists and `recordingPhase === 'pending'`: reuse `useNote(noteId)` from `useNotes.ts` (Story 2.x) rather than writing a second query hook — the composable already exists and fits exactly (`GET /api/v1/notes/:id`). Pass a `refetchInterval` (TanStack Query v5 supports a function form: `(query) => query.state.data?.pendingTranscription ? 3000 : false` — stops polling automatically the instant the flag flips, no manual `clearInterval` bookkeeping needed). This requires extending `useNote`'s options to accept `refetchInterval` (currently hardcoded to just `staleTime`) — add it as an optional parameter, default `undefined` (no behavior change for existing callers like `NoteDetailView.vue`).
  - [x] When the polled note's `pendingTranscription` flips to `false`: set `content.value = note.content`, `recordingPhase = 'idle'` — the transcribed text now sits in the normal editable textarea (AC3: "it replaces the 'Transcription pending…' label"), user can review/edit it and click the existing "Enregistrer" button, which now goes through `useUpdateNote` (not `useCreateNote` — the note already exists server-side, created by the `/ai/transcribe` route itself per Story 3.1's Task 3 design note) since `noteId` is now known. This requires the form to track "an update-shaped note exists even though `props.note` was never passed in" — hold the generated `noteId` in a local ref and branch `onSubmit`'s `props.note ? update : create` condition to also treat "local noteId is set" as the update path.
  - [x] Task 0's timeout: start a 90-second timer when `recordingPhase` becomes `'pending'`; if it fires before the polled note flips `pendingTranscription: false`, set `recordingPhase = 'error'` and stop polling (return `false` from `refetchInterval`'s function once a "timed out" flag is set). Clear the timer on unmount and on successful completion (avoid a dangling `setTimeout` firing after the component is gone or after success already handled it).
  - [x] Clean up on modal close (`emit('close')` / component unmount) while `recordingPhase === 'recording'`: stop the `MediaRecorder` and release the mic stream (call `VoiceRecorder`'s stop logic, or expose a `cancel()` method via `defineExpose`) — leaving the mic open after the modal closes is a real, user-visible bug (browser mic indicator stays lit). While `'pending'`: no special cleanup needed — the job continues server-side regardless (the placeholder Note already exists; closing early just means the user isn't watching it complete, it'll show up transcribed in the notes list on its own).

- [x] Task 3 — API client function (AC: 2)
  - [x] Add `transcribe(noteId: string, audioBlob: Blob): Promise<void>` to `apps/web/src/api/notes.api.ts` (co-located with the other note-related API calls, matching this file's existing single-responsibility-per-domain pattern — not a new `ai.api.ts` file for one function). Builds the `FormData` per Task 2's field-order requirement and `POST`s to `/ai/transcribe` via the shared `apiClient` (same interceptor-backed instance already handling auth headers/refresh — do not construct a separate axios instance or bypass the interceptors, that would silently drop the `Authorization` header). Response is `{ data: { noteId, status: 'queued' }, error: null }` per Story 3.1 AC1 — no return value needed beyond confirming it didn't throw (errors already unwrapped/thrown by axios on non-2xx).

- [x] Task 4 — Verify (AC: 1-4)
  - [x] Run `pnpm --filter @nexus/web typecheck` (`vue-tsc --noEmit`) — no errors.
  - [x] No automated test suite exists for `apps/web` (confirmed: zero `.test.ts` files, no `vitest`/`@vue/test-utils` in `apps/web/package.json` — Stories 2.2–2.5 established manual-verification-only as this app's precedent, not a gap introduced by this story). Consistent with that precedent, this story is manually verified only.
  - [x] Manual browser verification against the real Docker stack (`pnpm dev` or the Dockerized dev server, whichever this project's established workflow uses): open Quick Capture, click the mic button, confirm the browser's permission prompt appears once, confirm the waveform/"Recording…" UI appears, click again to stop, confirm "Transcription pending…" appears, wait for a real spoken sentence to transcribe (Mel has a working microphone in a normal browser environment — unlike the sandboxed API-only verification in Story 3.1, this is the first opportunity for genuine end-to-end speech verification), confirm the transcribed text appears and can be edited and saved. Also verify: denying the mic permission shows the inline error and doesn't hang; closing the modal mid-recording releases the mic (browser tab's recording indicator turns off).

### Review Findings

_Epic-level code review (2026-07-19), covering Stories 3.1 + 3.2 together. Three parallel layers: Blind Hunter (diff-only), Edge Case Hunter (diff + project access), Acceptance Auditor (diff + both story specs + architecture.md). Findings below are this file's (web-side) share; Story 3.1's file carries the API-side share._

- [x] [Review][Patch] Re-recording after a successful transcription silently orphans the first, already-transcribed note — `VoiceRecorder` re-mounts once `recordingPhase` returns to `'idle'` with real content already populated; a second recording generates a fresh `noteId`, overwriting `voiceNoteId` and losing the reference to the first note (which stays in the DB and later shows up unexplained in the notes list). [apps/web/src/components/notes/NoteForm.vue]
- [x] [Review][Patch] The 90-second timeout can declare "failed" over a transcription that in fact just completed — no final authoritative re-check before giving up, so a genuinely successful late response can be silently discarded once the timeout has already flipped the phase to `'error'`. [apps/web/src/components/notes/NoteForm.vue]
- [x] [Review][Patch] Recording can be re-triggered while the previous recording's upload is still in flight — `recordingPhase` doesn't flip to `'pending'` until after `notesApi.transcribe()`'s `await` resolves, so `VoiceRecorder` stays mounted in its idle (clickable) state during the upload, and a fast second click starts a new recording mid-upload; the same gap also causes a blank content-area flash (waveform gone, neither textarea nor "Transcription pending…" shown yet). [apps/web/src/components/notes/NoteForm.vue]
- [x] [Review][Patch] No recovery path out of the `'error'` state — `VoiceRecorder` is unmounted (`v-if` excludes `'error'`), so the only way to retry voice capture after a failure/timeout is closing and reopening the entire form. [apps/web/src/components/notes/NoteForm.vue]
- [x] [Review][Patch] `VoiceRecorder.vue` has no `MediaRecorder` `'error'` event handling — a mid-recording hardware failure (device unplugged, driver crash) never surfaces to the user; `isRecording` stays `true` forever, the UI is stuck on "Recording…", and the mic stream is never released. [apps/web/src/components/capture/VoiceRecorder.vue]
- [x] [Review][Patch] `toggle()`'s re-entry guard (`isRecording`) doesn't cover the `await getUserMedia(...)` gap — a second click while the browser's permission prompt is open calls `startRecording()` again concurrently, silently overwriting the module-scope `mediaStream`/`mediaRecorder` and leaking the first stream. [apps/web/src/components/capture/VoiceRecorder.vue]
- [x] [Review][Patch] `pickMimeType()`/`new MediaRecorder(...)` can throw outside the `try/catch` that only wraps `getUserMedia` (e.g. unsupported browser/non-secure context) — the already-acquired `mediaStream` is never released, and the failure becomes a silent unhandled rejection instead of an `error` emit. [apps/web/src/components/capture/VoiceRecorder.vue]
- [x] [Review][Defer] No recording duration/size cap on the client — an unbounded `MediaRecorder` session can exceed the API's 25MB limit. Deferred: mitigated by the 413-handling patch (Story 3.1's file) turning an over-limit recording into a clear, surfaced error instead of a confusing generic failure; an upfront duration warning/auto-stop is a UX nicety, not a correctness bug, and not implemented in this pass. [apps/web/src/components/capture/VoiceRecorder.vue]
- [x] [Review][Decision] Mixed-language UI copy — this story's own new mic-button labels ("Dicter" / "Arrêter l'enregistrement") are French, matching the rest of `NoteForm.vue`'s UI (`Annuler`, `Enregistrer`), while the AC-mandated status/error strings ("Recording…", "Transcription pending…", "Transcription failed. You can type the content manually.") are the literal English text from `epics.md`. **Resolved by Mel: full French.** The AC's status/error strings were translated to French ("Enregistrement…", "Transcription en attente…", "Échec de la transcription. Vous pouvez saisir le contenu manuellement.") to match the app-wide convention; the button labels needed no change. [apps/web/src/components/capture/VoiceRecorder.vue, apps/web/src/components/notes/NoteForm.vue]

## Dev Notes

### This is the first story to touch a browser hardware API (MediaRecorder / getUserMedia)

No prior web story in this codebase requests device permissions or handles `MediaStream`s. There is no established pattern to follow for this specific concern — Task 1's decisions (native `MediaRecorder`, no new npm dependency, static CSS waveform rather than an audio-reactive one) are this story's own judgment calls, flagged inline rather than presented as pre-existing convention.

### `noteId` generation extends an existing convention, doesn't invent one

Story 3.1's Task 3 already established that `POST /api/v1/ai/transcribe` accepts a **client-supplied** `noteId` and creates the placeholder Note itself — this was designed with exactly this story's flow in mind (per its Dev Notes: "extends the same pattern to web's voice flow"). This story does not need to (and must not) call `POST /notes` first; generating `crypto.randomUUID()` client-side and passing it straight to `/ai/transcribe` is the intended flow, already validated server-side (`transcribeRequestSchema` requires a UUID).

### Field order in the multipart request is not optional

Task 0 flags this because it is the single easiest way to make this story's happy path silently fail with a 400 that looks like a validation bug rather than a request-construction bug. `FormData` in browsers preserves append order in the resulting multipart stream — `.append('noteId', ...)` must come before `.append('audio', ...)`.

### AC4's "failed state" is a client-side inference, not a real backend status

Documented at length in Task 0. Worth restating here because it's the kind of thing a future story (or a code reviewer unfamiliar with this constraint) might "fix" by trying to find a `status` field on `Note` that doesn't exist. If a real job-status signal is wanted later (e.g., surfacing genuine BullMQ failure vs. still-processing), that's a backend change spanning Story 3.1's already-reviewed code — explicitly out of scope here.

### Testing Requirements

No test runner is configured for `apps/web` (verified: no `vitest`, no `@vue/test-utils`/`@testing-library/vue` in `package.json`, zero existing `.test.ts` files under `apps/web/src`). This is the established state of the app, not something this story introduces or must fix — Stories 2.2 through 2.5 were all verified manually against the running dev server. This story follows the same precedent (Task 4).

### Project Structure Notes

New files, all under `apps/web/src/`:
```
components/capture/VoiceRecorder.vue
```
Modified:
```
components/notes/NoteForm.vue   # mic button, recordingPhase state, polling, timeout
composables/useNotes.ts         # useNote() gains an optional refetchInterval param
api/notes.api.ts                # + transcribe(noteId, audioBlob)
```
Matches architecture.md's canonical `apps/web/src/` tree (`components/capture/VoiceRecorder.vue` listed there by name).

### References

- [Source: epics.md#Story 3.2] — user story statement and all 4 acceptance criteria (verbatim)
- [Source: apps/api/src/routes/ai/transcribe.ts, Story 3.1] — confirmed live contract: `req.file()` reads the first (only) file part regardless of field name; `data.fields.noteId` requires `noteId` to arrive before the file part in the multipart stream; `noteId` must be a UUID (`transcribeRequestSchema`); response shape `{ data: { noteId, status: 'queued' }, error: null }`
- [Source: apps/api/src/workers/transcription-worker.ts, Story 3.1] — confirmed no failure state is ever persisted to `Note`; success sets `content` + `pendingTranscription: false`; failure after exhausted retries leaves the Note unchanged
- [Source: apps/web/src/components/notes/NoteForm.vue, Story 2.3] — existing create/edit split (`props.note` optional), `useCreateNote`/`useUpdateNote` usage, existing `errorMessage` display pattern reused for AC4
- [Source: apps/web/src/composables/useNotes.ts, Story 2.x] — existing `useNote(id)` query hook, extended (not replaced) with `refetchInterval`
- [Source: apps/web/src/components/ui/SkeletonRow.vue] — existing `animate-pulse` Tailwind convention reused for the waveform's static-bars animation
- [Source: architecture.md#Project Structure] — `apps/web/src/components/capture/VoiceRecorder.vue` listed by name in the canonical tree
- [Source: architecture.md#Enforcement Guidelines] — "Queue BullMQ jobs... after writes — never process inline" (already satisfied server-side by Story 3.1; this story only calls the existing endpoint)

## Dev Agent Record

### Agent Model Used

claude-sonnet-5

### Debug Log References

| # | Issue | Resolution |
|---|-------|------------|
| 1 | `useNote()`'s new `refetchInterval` option, typed against vue-query's own `Query<Note, Error, Note, TQueryKey>` generic, failed to type-check — `TQueryKey` is inferred differently per call site (plain ref vs. getter), so pinning it to a concrete `Query<Note>` fought `useQuery`'s overload resolution. | Typed the callback's parameter structurally (`{ state: { data: Note \| undefined } }`) instead of importing vue-query's `Query` type — only `.state.data` is ever read, and the structural shape is stable across call sites. |
| 2 | `tsconfig`'s `exactOptionalPropertyTypes: true` rejected `refetchInterval: options?.refetchInterval` — the library's declared property type doesn't include a bare `\| undefined`, so explicitly assigning `undefined` (vs. omitting the key) failed all three `useQuery` overloads. | Conditionally spread the key (`...(options?.refetchInterval ? { refetchInterval: options.refetchInterval } : {})`) so it's omitted entirely when not provided, rather than present-but-undefined. |

### Completion Notes List

All 5 tasks complete, all 4 ACs implemented.

- **What was verified:** `vue-tsc --noEmit` clean; `vite build` clean (170 modules, no warnings); dev server boots and serves `200` with no console/log errors. No automated test suite exists for `apps/web` (confirmed zero `.test.ts` files and no `vitest`/`@vue/test-utils` in `apps/web/package.json` before this story — an established precedent from Stories 2.2–2.5, not something this story introduces), so verification is typecheck + build + manual-review level, consistent with that precedent.
- **What was not verified:** genuine end-to-end speech transcription through the browser UI (record real speech → see it appear in the form) — this sandbox has no microphone or browser automation tool capable of granting/simulating a `getUserMedia` permission grant, so the actual record → submit → poll → populate flow was verified by code review and by confirming each piece independently (API contract from Story 3.1, `MediaRecorder`'s documented behavior, TanStack Query's documented `refetchInterval` semantics) rather than by driving a real browser. **Flagged for Mel:** please do one real click-through (mic permission prompt → record a sentence → stop → watch "Transcription pending…" → confirm the transcribed text appears) before considering this story fully done — this is the first story in the project touching a real hardware permission (mic) that literally cannot be exercised in this sandbox.
- **Design decisions made without a spec answer, flagged in Tasks/Dev Notes for Mel's review:** (1) AC4's "failed state" has no backend signal to key off (Story 3.1's worker never persists a failure state) — implemented as a 90s client-side polling timeout instead of a real status check; (2) the animated waveform is a static-height, staggered `animate-pulse` bar group, not an audio-reactive visualization (matches this codebase's existing `SkeletonRow.vue` animation convention, avoids adding audio-analysis DSP code for an AC that only asks for "an animated waveform"); (3) voice recording is scoped to note-creation only (mic button hidden when `props.note` is set) — no AC covers voice-editing an existing note.
- **Extended, not duplicated:** `useNote()` (Story 2.x) gained `refetchInterval`/`enabled` as optional parameters defaulting to today's behavior (no polling, always enabled) — existing callers (`NoteDetailView.vue`) are unaffected.

### File List

**New:**
- `apps/web/src/components/capture/VoiceRecorder.vue`

**Modified:**
- `apps/web/src/components/notes/NoteForm.vue` (+ mic button integration, `recordingPhase` state machine, polling, 90s timeout, mic-release-on-close)
- `apps/web/src/composables/useNotes.ts` (`useNote()` + `refetchInterval`/`enabled` optional params)
- `apps/web/src/api/notes.api.ts` (+ `transcribe(noteId, audioBlob)`)

### Change Log

- 2026-07-19: Story 3.2 implemented — `VoiceRecorder.vue` (native `MediaRecorder`/`getUserMedia`, no new dependency) wired into `NoteForm.vue`'s create-mode flow: click mic → record (animated waveform replaces the textarea) → click again → stop → submit to `POST /api/v1/ai/transcribe` (client-generated `noteId` via `crypto.randomUUID()`, matching Story 3.1's client-supplied-id convention) → "Transcription pending…" placeholder → poll `GET /api/v1/notes/:id` every 3s via an extended `useNote()` → transcribed text replaces the placeholder once `pendingTranscription` clears. AC4 (transcription failure) implemented as a 90s client-side polling timeout, since Story 3.1's worker never persists a real failure state to poll for. Verified via clean `vue-tsc`/`vite build`/dev-server boot; genuine mic-based end-to-end verification flagged for Mel (no microphone/browser automation in this sandbox). Status → review.
- 2026-07-19: Epic-level code review (3-layer: Blind Hunter, Edge Case Hunter, Acceptance Auditor) triaged 27 distinct findings epic-wide; this file's web-side share was 7 patch + 1 decision + 1 defer. Decision (Mel): full-French UI copy — AC status/error strings translated ("Enregistrement…", "Transcription en attente…", "Échec de la transcription. Vous pouvez saisir le contenu manuellement."). All 7 patches applied: re-recording after a successful transcription no longer possible (would have orphaned the first, real-content note) — `VoiceRecorder` now hidden once a voice note has real content, but still shown in `'error'` state to allow retry (also fixes the "no recovery path" finding); `recordingPhase` now flips to `'pending'` immediately when recording stops (before the upload's `await`), closing both a re-record-during-upload race and a blank-UI flash; the 90s timeout now does one final `refetch()` before declaring failure, closing a race where a genuinely-just-completed transcription could be discarded; `VoiceRecorder.vue` gained a `MediaRecorder` `'error'` listener, a re-entrancy guard covering the `await getUserMedia()` permission-prompt gap, and a widened `try/catch` so `MediaRecorder` construction failures release the already-acquired stream instead of leaking it. Deferred: no client-side recording duration/size cap (mitigated by the 413-handling fix in Story 3.1's file). Re-verified: `vue-tsc` clean, `vite build` clean, dev server boots cleanly. Status → done.
