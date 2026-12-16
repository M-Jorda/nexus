import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { parseEnv } from '../../config/env.js'

// A generous but bounded ceiling — Whisper's own transcription time scales
// with audio length and available CPU (this project runs it locally, no
// GPU guarantee), so this must tolerate a genuinely slow-but-working
// transcription. Without it, a hung container stalls the job forever: no
// fetch ever resolves or rejects, so BullMQ's retry/backoff never triggers,
// and — since a Worker defaults to concurrency 1 — the whole transcription
// queue stalls behind it.
const WHISPER_TIMEOUT_MS = 5 * 60 * 1000

// Best-effort mapping so Whisper (and any ffmpeg it shells out to) gets a
// real filename/content-type to sniff the container format from, instead of
// an extensionless, type-less blob. Falls back to a generic binary type for
// anything unrecognized rather than guessing wrong.
const EXT_TO_MIME: Record<string, string> = {
  '.webm': 'audio/webm',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
}

// Confirmed against the live onerahmet/openai-whisper-asr-webservice
// container's own OpenAPI schema and a real request: the multipart field
// name is fixed by that image as `audio_file`, and `output=txt` returns the
// transcription as a plain-text response body, not JSON.
export async function transcribeAudio(audioPath: string): Promise<string> {
  const buffer = await readFile(audioPath)
  const ext = extname(audioPath).toLowerCase()
  const mimeType = EXT_TO_MIME[ext] ?? 'application/octet-stream'

  const form = new FormData()
  form.append('audio_file', new Blob([buffer], { type: mimeType }), `audio${ext}`)

  const baseUrl = parseEnv().NEXUS_WHISPER_BASE_URL
  const res = await fetch(`${baseUrl}/asr?output=txt&task=transcribe`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(WHISPER_TIMEOUT_MS),
  })

  if (!res.ok) {
    throw new Error(`Whisper request failed: ${res.status} ${res.statusText}`)
  }

  return res.text()
}
