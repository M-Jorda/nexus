// SDK 54+: the classic functions live in /legacy.
import { dictionaryHint } from '../lib/dictionary';
import * as FileSystem from 'expo-file-system/legacy';
import { getGeminiKey } from '../lib/secure-store';
import { L } from '../i18n';
import { aiLanguage } from '../i18n/ai-language';

// Mel, 2026-10-05 — the phone asks Gemini itself when the PC is off but the
// phone has internet, with Mel's own key (Réglages → IA). Same model and
// structured answers as the PC (apps/api/src/services/ai/llm-chat-service.ts).
// The key goes in a header, never in a URL or an error message.

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const UPLOAD_URL = 'https://generativelanguage.googleapis.com/upload/v1beta/files';
export const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const TIMEOUT_MS = 60_000;

export type GeminiDirectErrorKind = 'no_key' | 'auth' | 'quota' | 'unavailable' | 'bad_response';

// Mel, 2026-11-03 — « si ça échoue, selon le problème, je veux que ça
// réessaie, sauf cas déconseillé »: each error says whether another try may
// work, and after how long (null: retrying would fail the same way — no
// key, a refused key, the day's quota, a request or video Gemini refuses).
const RETRY = { network: 20_000, server: 20_000, quota: 65_000, answer: 3_000 } as const;

export class GeminiDirectError extends Error {
  readonly kind: GeminiDirectErrorKind;
  readonly retryInMs: number | null;

  constructor(kind: GeminiDirectErrorKind, message: string, retryInMs: number | null = null) {
    super(message);
    this.name = 'GeminiDirectError';
    this.kind = kind;
    this.retryInMs = retryInMs;
  }
}

interface GenerateContentResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>;
  promptFeedback?: { blockReason?: string };
}

async function generate(
  prompt: string,
  system: string,
  generationConfig: Record<string, unknown>,
  key?: string,
  // A photo or a recording, sent inline; or a video uploaded first (uploadVideo).
  media?: { base64: string; mimeType: string } | UploadedVideo,
  timeoutMs = TIMEOUT_MS,
): Promise<string> {
  const apiKey = key ?? (await getGeminiKey());
  if (!apiKey) throw new GeminiDirectError('no_key', L().socle.gemini.noKey);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/models/${GEMINI_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [
          {
            role: 'user',
            parts: [...(media ? [mediaPart(media)] : []), { text: prompt }],
          },
        ],
        generationConfig,
      }),
      signal: controller.signal,
    });
  } catch {
    throw new GeminiDirectError(
      'unavailable',
      controller.signal.aborted ? L().socle.gemini.timeout : L().socle.gemini.unreachable,
      RETRY.network,
    );
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throwFor(res.status, await res.text().catch(() => ''));
  const body = (await res.json()) as GenerateContentResponse;
  if (body.promptFeedback?.blockReason) throw new GeminiDirectError('bad_response', L().socle.gemini.refused);
  const text = (body.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? '').join('');
  if (!text.trim()) throw new GeminiDirectError('bad_response', L().socle.gemini.empty, RETRY.answer);
  return text;
}

// A video Gemini reads only between startSec and endSec, at fps frames a second.
interface UploadedVideo {
  fileUri: string;
  mimeType: string;
  fps?: number;
  startSec?: number;
  endSec?: number;
}

function mediaPart(media: { base64: string; mimeType: string } | UploadedVideo) {
  if ('base64' in media) return { inline_data: { mime_type: media.mimeType, data: media.base64 } };
  const metadata = {
    ...(media.fps && { fps: media.fps }),
    ...(media.startSec !== undefined && { start_offset: `${Math.floor(media.startSec)}s` }),
    ...(media.endSec !== undefined && { end_offset: `${Math.ceil(media.endSec)}s` }),
  };
  return {
    file_data: { mime_type: media.mimeType, file_uri: media.fileUri },
    ...(Object.keys(metadata).length && { video_metadata: metadata }),
  };
}

function throwFor(status: number, body: string): never {
  if (status === 429) {
    // The free tier counts per minute and per day: only the first passes.
    if (/per.?day|PerDay/i.test(body)) {
      throw new GeminiDirectError('quota', L().socle.gemini.quotaDay);
    }
    throw new GeminiDirectError('quota', L().socle.gemini.quotaMinute, RETRY.quota);
  }
  if (status === 401 || status === 403 || body.includes('API_KEY_INVALID')) {
    throw new GeminiDirectError('auth', L().socle.gemini.badKey);
  }
  if (status >= 500 || status === 408) {
    throw new GeminiDirectError('unavailable', L().socle.gemini.struggling(status), RETRY.server);
  }
  throw new GeminiDirectError('unavailable', L().socle.gemini.refusedStatus(status));
}

// JSON matching `schema` (Gemini's OpenAPI subset); the caller validates it.
export async function geminiJson(
  prompt: string,
  system: string,
  schema: object,
  options: { temperature?: number } = {},
): Promise<unknown> {
  const text = await generate(prompt, system, {
    responseMimeType: 'application/json',
    responseSchema: schema,
    temperature: options.temperature ?? 0.2,
  });
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new GeminiDirectError('bad_response', L().socle.gemini.unreadable, RETRY.answer);
  }
}

// Mel, 2026-10-05 — the same with a photo (a dish to estimate).
export async function geminiJsonWithImage(
  prompt: string,
  system: string,
  schema: object,
  image: { base64: string; mimeType: string },
): Promise<unknown> {
  const text = await generate(
    prompt,
    system,
    { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.2 },
    undefined,
    image,
  );
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new GeminiDirectError('bad_response', L().socle.gemini.unreadable, RETRY.answer);
  }
}

// Mel, 2026-10-24 — a set filmed for the coach (training/form-check.ts). A
// video is too heavy to go inline (a request stops near 20 MB): it is sent
// from the disk to Gemini's file store, read once Gemini has processed it,
// and deleted there right after, whatever happens.
const VIDEO_TIMEOUT_MS = 180_000;
const PROCESSING_WAIT_MS = 120_000;

export async function geminiJsonWithVideo(
  prompt: string,
  system: string,
  schema: object,
  video: { uri: string; mimeType: string; fps?: number; startSec?: number; endSec?: number },
): Promise<unknown> {
  const key = await getGeminiKey();
  if (!key) throw new GeminiDirectError('no_key', L().socle.gemini.noKey);
  const file = await uploadVideo(key, video.uri, video.mimeType);
  try {
    const text = await generate(
      prompt,
      system,
      { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.2 },
      key,
      { fileUri: file.uri, mimeType: video.mimeType, fps: video.fps, startSec: video.startSec, endSec: video.endSec },
      VIDEO_TIMEOUT_MS,
    );
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new GeminiDirectError('bad_response', L().socle.gemini.unreadable, RETRY.answer);
    }
  } finally {
    deleteFile(key, file.name);
  }
}

function deleteFile(key: string, name: string): void {
  void fetch(`${BASE_URL}/${name}`, { method: 'DELETE', headers: { 'x-goog-api-key': key } }).catch(() => {});
}

interface GeminiFile {
  name: string;
  uri: string;
  state?: 'PROCESSING' | 'ACTIVE' | 'FAILED';
}

async function uploadVideo(key: string, uri: string, mimeType: string): Promise<GeminiFile> {
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists || !info.size) throw new GeminiDirectError('bad_response', L().socle.gemini.videoMissing);
  let start: Response;
  try {
    start = await fetch(UPLOAD_URL, {
      method: 'POST',
      headers: {
        'x-goog-api-key': key,
        'Content-Type': 'application/json',
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(info.size),
        'X-Goog-Upload-Header-Content-Type': mimeType,
      },
      body: JSON.stringify({ file: { display_name: 'serie' } }),
    });
  } catch {
    throw new GeminiDirectError('unavailable', L().socle.gemini.unreachable, RETRY.network);
  }
  if (!start.ok) throwFor(start.status, await start.text().catch(() => ''));
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!uploadUrl) {
    throw new GeminiDirectError('bad_response', L().socle.gemini.videoNotOpened, RETRY.server);
  }

  let sent: FileSystem.FileSystemUploadResult;
  try {
    sent = await FileSystem.uploadAsync(uploadUrl, uri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: { 'x-goog-api-key': key, 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' },
    });
  } catch {
    throw new GeminiDirectError('unavailable', L().socle.gemini.videoCut, RETRY.network);
  }
  if (sent.status < 200 || sent.status >= 300) throwFor(sent.status, sent.body);
  let file: GeminiFile | undefined;
  try {
    file = (JSON.parse(sent.body) as { file?: GeminiFile }).file;
  } catch {
    // Handled below.
  }
  if (!file?.name || !file.uri) {
    throw new GeminiDirectError('bad_response', L().socle.gemini.videoNotKept, RETRY.server);
  }

  // A video is processed before it can be read (a few seconds).
  const until = Date.now() + PROCESSING_WAIT_MS;
  while (file.state === 'PROCESSING') {
    if (Date.now() > until) {
      deleteFile(key, file.name);
      throw new GeminiDirectError('unavailable', L().socle.gemini.videoSlow, RETRY.server);
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    try {
      const res: Response = await fetch(`${BASE_URL}/${file.name}`, { headers: { 'x-goog-api-key': key } });
      if (res.ok) file = { ...file, ...((await res.json()) as GeminiFile) };
    } catch {
      // One missed look: the next one.
    }
  }
  if (file.state === 'FAILED') {
    deleteFile(key, file.name);
    throw new GeminiDirectError('bad_response', L().socle.gemini.videoUnreadable);
  }
  return file;
}

// Mel, 2026-10-06 — a dictation made with the PC off but internet at hand:
// transcribed here, with the PC's own instruction (apps/api/src/services/ai/
// speech-service.ts). '' when nothing was said.
const SILENCE = '(vide)';
// The language most often spoken: the app's (Mel, 2026-11-04 — fr/en/es).
const transcriptionInstruction = (): string =>
  `Transcris cet enregistrement mot pour mot, dans la langue parlée (le plus souvent : ${aiLanguage()}), avec une orthographe et une ponctuation correctes : accents, apostrophes (« l'ami », pas « lami »), noms propres. Ne résume pas, ne corrige pas le fond, n'ajoute rien. Réponds uniquement par la transcription. Si l'enregistrement ne contient aucune parole, réponds exactement ${SILENCE}.`;
const TRANSCRIPTION_TIMEOUT_MS = 120_000;

export async function geminiTranscribe(audio: { base64: string; mimeType: string }): Promise<string> {
  // Mel, 2026-11-03: Mel's own words (src/lib/dictionary.ts), written as Mel spells them.
  const hint = await dictionaryHint();
  const text = (
    await generate(
      'Transcris cet enregistrement.',
      hint ? `${transcriptionInstruction()}\n${hint}` : transcriptionInstruction(),
      { temperature: 0 },
      undefined,
      audio,
      TRANSCRIPTION_TIMEOUT_MS,
    )
  ).trim();
  return text === SILENCE ? '' : text;
}

// A one-word round trip: does this key work?
export async function checkGeminiKey(key: string): Promise<void> {
  await generate('Reply with: ok', 'Answer in one word.', { temperature: 0 }, key);
}
