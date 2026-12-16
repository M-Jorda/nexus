# Epic 3: Voice Capture & Transcription

Mel can dictate voice notes on web and mobile, with automatic local transcription via Whisper and offline audio queuing on mobile.

## Story 3.1: Whisper transcription pipeline

As a developer,
I want the Whisper container integrated with a BullMQ worker,
So that audio transcription runs asynchronously without blocking the API.

**Acceptance Criteria:**

**Given** `POST /api/v1/ai/transcribe` is called with an audio file (multipart/form-data) and a `noteId`,
**When** the request is received,
**Then** the audio file is saved to disk, a `transcribe-audio` BullMQ job is enqueued with `{ noteId, audioPath, userId }`, and `{ data: { noteId, status: 'queued' }, error: null }` is returned immediately.

**Given** the `transcription-worker.ts` processes the job,
**When** `POST http://whisper:9000/asr` is called with the audio file,
**Then** the transcribed text is written to `Note.content` in PostgreSQL and the `pending_transcription` flag is cleared.

**Given** the Whisper container is unavailable,
**When** the job is attempted,
**Then** BullMQ retries with exponential backoff (up to 5 attempts); the Note remains with `content: null` and `pending_transcription: true` until transcription succeeds.

**Given** a Note is fetched after transcription completes,
**When** `GET /api/v1/notes/:id` is called,
**Then** the `content` field contains the transcribed text and no pending flag is present.

---

## Story 3.2: Web — Voice recorder component in the note form

As Mel,
I want to dictate a voice note on the web with a visible recording indicator,
So that I can capture thoughts by speaking without switching to another tool.

**Acceptance Criteria:**

**Given** the note creation form (Quick Capture or Notes view),
**When** the mic button is clicked,
**Then** recording starts immediately (no hold-to-record) and an animated waveform with the label "Recording…" appears in the text area.

**Given** recording is in progress, when the mic button is clicked again,
**Then** recording stops, the audio is submitted to `POST /api/v1/ai/transcribe`, and the note form shows "Transcription pending…" in the content area.

**Given** transcription completes (TanStack Query polling `GET /api/v1/notes/:id` every 3s while pending),
**When** the transcribed text is available,
**Then** it replaces the "Transcription pending…" label in the form.

**Given** a transcription error occurs, when the polling detects a failed state,
**Then** an inline error message is shown: "Transcription failed. You can type the content manually."

---

## Story 3.3: Mobile — Voice capture in Capture Sheet and offline audio queuing

As Mel,
I want to record a voice note on my phone even when offline,
So that I never lose a thought because I'm not connected to my PC.

**Acceptance Criteria:**

**Given** the CaptureSheet is open in "Note" mode and the phone is connected to the PC,
**When** the mic button (on the keyboard toolbar) is tapped,
**Then** recording starts and an animated waveform + "Recording…" label appears.

**Given** recording stops when connected,
**When** the audio is submitted,
**Then** `POST /api/v1/ai/transcribe` is called and the created Note shows "Transcription pending" in the Capture Hub list.

**Given** the phone is offline, when the mic button is tapped and recording stops,
**Then** the audio file is saved to Expo FileSystem, a WatermelonDB NoteModel entry is created with `content: null` and `pending_transcription: true`, and the label in the sheet reads "Voice unavailable — audio queued."

**Given** the audio is queued offline, when sync runs on reconnect,
**Then** the audio file path is included in the sync operation payload and a `transcribe-audio` BullMQ job is enqueued on the PC.

**Given** the app is force-closed while audio is queued,
**When** the app is relaunched,
**Then** the audio file still exists in Expo FileSystem and the WatermelonDB record with `pending_transcription: true` is present and retried on next sync.

---
