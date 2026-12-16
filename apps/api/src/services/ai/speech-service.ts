import { readFile, stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { parseEnv } from '../../config/env.js'
import { GeminiError, callGemini } from './gemini-client.js'
import { transcribeAudio as transcribeWithWhisper } from './whisper-client.js'

// Mel, 2026-09-25: dictations are transcribed by Gemini — the local Whisper
// `base` model wrote "Marie" for "Marc" and "Lami" for "l'ami". The audio
// now goes to Google too (PRD privacy exception, decided by Mel). Whisper
// stays as the fallback for what Gemini can't take.

const TRANSCRIPTION_TIMEOUT_MS = 120_000
// Inline audio must fit in a 20 MB request once base64-encoded (×4/3).
const MAX_INLINE_BYTES = 14 * 1024 * 1024
// The phone records AAC in an MP4 container (.m4a).
const GEMINI_AUDIO_MIME: Record<string, string> = {
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.aac': 'audio/aac',
  '.mp3': 'audio/mp3',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
}

// A marker instead of "": an empty answer can't be told apart from a
// failed one, and a model asked for "the transcript" of silence tends to
// invent one.
const SILENCE = '(vide)'

const TRANSCRIPTION_INSTRUCTION = `Transcris cet enregistrement mot pour mot, dans la langue parlée (le plus souvent le français), avec une orthographe et une ponctuation correctes : accents, apostrophes (« l'ami », pas « lami »), noms propres. Ne résume pas, ne corrige pas le fond, n'ajoute rien. Réponds uniquement par la transcription. Si l'enregistrement ne contient aucune parole, réponds exactement ${SILENCE}.`

interface GenerateContentResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
}

async function transcribeWithGemini(audioPath: string): Promise<string> {
  const env = parseEnv()
  const mimeType = GEMINI_AUDIO_MIME[extname(audioPath).toLowerCase()]
  if (!mimeType) {
    throw new GeminiError('bad_request', `Unsupported audio type for Gemini: ${extname(audioPath)}`)
  }
  const { size } = await stat(audioPath)
  if (size > MAX_INLINE_BYTES) {
    throw new GeminiError(
      'bad_request',
      `Audio too large for an inline Gemini request (${size} bytes)`,
    )
  }
  const audio = await readFile(audioPath)
  const body = (await callGemini(
    `models/${env.NEXUS_GEMINI_CHAT_MODEL}:generateContent`,
    {
      systemInstruction: { parts: [{ text: TRANSCRIPTION_INSTRUCTION }] },
      contents: [
        { role: 'user', parts: [{ inlineData: { mimeType, data: audio.toString('base64') } }] },
      ],
      generationConfig: { temperature: 0 },
    },
    TRANSCRIPTION_TIMEOUT_MS,
  )) as GenerateContentResponse
  const text = (body.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part.text ?? '')
    .join('')
    .trim()
  return text === SILENCE ? '' : text
}

// Called only from workers/transcription-worker.ts. Mel, 2026-09-25:
// Whisper takes over whenever Gemini can't answer (quota — 15 requests a
// minute, 500 a day on the free tier —, outage, refused request): a
// dictation always gets its text now, if a less accurate one. Only when
// Whisper fails too does the error propagate, so BullMQ retries later.
export async function transcribe(audioPath: string): Promise<string> {
  if (parseEnv().NEXUS_TRANSCRIPTION_PROVIDER === 'whisper') {
    return transcribeWithWhisper(audioPath)
  }
  try {
    return await transcribeWithGemini(audioPath)
  } catch (geminiError) {
    console.warn(
      `transcription: Gemini unavailable (${String(geminiError)}) — falling back to Whisper`,
    )
    try {
      return await transcribeWithWhisper(audioPath)
    } catch {
      // Both down: surface the Gemini error — a quota/outage one is
      // retryable, which is what should drive the retry.
      throw geminiError
    }
  }
}
