import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseEnv } from '../../config/env.js'
import { GeminiError, callGemini } from './gemini-client.js'
import { type ClaudeModel, claudeEnabled, runClaude } from './claude-cli.js'
import { NexusError } from '../../lib/nexus-error.js'

// A multi-paragraph answer over a few KB of context — Flash-Lite answers in
// seconds, but a bounded ceiling keeps a stuck request from holding the
// chat queue.
const CHAT_TIMEOUT_MS = 60_000

// Claude Code starts a process and thinks before answering: more time than
// Gemini's call (a lesson is given CLAUDE_LONG_MS by its caller).
const CLAUDE_MIN_TIMEOUT_MS = 180_000

// Mel, 2026-10-05 — who answers: Claude (`claude -p`, opus or sonnet) when
// the caller asks for it and it's configured; Gemini otherwise, and whenever
// Claude fails (quota of the subscription, token expired, outage) — the
// work never waits on Claude.
export interface AiRoute {
  claude?: ClaudeModel
  // Claude may read NEXUS's code itself (Demande à NEXUS).
  readRepo?: boolean
  claudeTimeoutMs?: number
  // Mel, 2026-10-06 — the journal: Claude on the PC or nobody (never Gemini).
  claudeOnly?: boolean
}

async function viaClaude<T>(route: AiRoute, run: () => Promise<T>): Promise<T | undefined> {
  if (!route.claude || !claudeEnabled()) {
    if (route.claudeOnly) throw new NexusError('CLAUDE_UNAVAILABLE', 503, 'Claude is not available on the PC')
    return undefined
  }
  try {
    return await run()
  } catch (err) {
    if (route.claudeOnly) {
      console.warn(`ai: Claude (${route.claude}) unavailable, and only Claude may answer — ${String(err)}`)
      throw new NexusError('CLAUDE_UNAVAILABLE', 503, 'Claude is not available on the PC')
    }
    console.warn(`ai: Claude (${route.claude}) unavailable, Gemini answers — ${String(err)}`)
    return undefined
  }
}

interface GenerateContentResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>
  promptFeedback?: { blockReason?: string }
}

// Mirrors embedding-service.ts: invoked only from rag-service.ts (itself only
// run by workers/chat-worker.ts) — never from a route handler.
export async function generateChatCompletion(
  prompt: string,
  systemInstruction: string,
  route: AiRoute = {},
): Promise<string> {
  const answer = await viaClaude(route, async () =>
    String(
      await runClaude({
        prompt,
        system: systemInstruction,
        model: route.claude!,
        readRepo: route.readRepo === true,
        timeoutMs: route.claudeTimeoutMs ?? CLAUDE_MIN_TIMEOUT_MS,
      }),
    ),
  )
  if (answer !== undefined) return answer
  const env = parseEnv()
  const body = (await callGemini(
    `models/${env.NEXUS_GEMINI_CHAT_MODEL}:generateContent`,
    {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    },
    CHAT_TIMEOUT_MS,
  )) as GenerateContentResponse

  if (body.promptFeedback?.blockReason) {
    throw new GeminiError(
      'bad_response',
      `Gemini blocked the prompt: ${body.promptFeedback.blockReason}`,
    )
  }

  const text = (body.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part.text ?? '')
    .join('')
    .trim()
  if (text.length === 0) {
    const reason = body.candidates?.[0]?.finishReason ?? 'no candidate'
    throw new GeminiError('bad_response', `Gemini returned an empty chat response (${reason})`)
  }
  return text
}

// Story 17.2: structured output — Gemini answers with JSON matching
// `responseSchema` (OpenAPI subset: OBJECT/ARRAY/STRING, nullable, enum).
// The caller still validates it; this only guarantees parseable JSON.
export async function generateJson(
  prompt: string,
  systemInstruction: string,
  responseSchema: object,
  // Mel, 2026-09-28: the evening lesson writes ~1,200 words — more time and
  // a warmer temperature than the sorting/coach calls' defaults.
  options: { timeoutMs?: number; temperature?: number } & AiRoute = {},
): Promise<unknown> {
  return (await generateJsonWithSource(prompt, systemInstruction, responseSchema, options)).value
}

// The same, saying who answered (Mel, 2026-10-05: the phone shows it).
export async function generateJsonWithSource(
  prompt: string,
  systemInstruction: string,
  responseSchema: object,
  options: { timeoutMs?: number; temperature?: number } & AiRoute = {},
): Promise<{ value: unknown; by: 'claude' | 'gemini' }> {
  const answer = await viaClaude(options, () =>
    runClaude({
      prompt,
      system: systemInstruction,
      model: options.claude!,
      schema: responseSchema,
      readRepo: options.readRepo === true,
      timeoutMs: options.claudeTimeoutMs ?? Math.max(CLAUDE_MIN_TIMEOUT_MS, options.timeoutMs ?? 0),
    }),
  )
  if (answer !== undefined) return { value: answer, by: 'claude' }
  const env = parseEnv()
  const body = (await callGemini(
    `models/${env.NEXUS_GEMINI_CHAT_MODEL}:generateContent`,
    {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema, temperature: options.temperature ?? 0.2 },
    },
    options.timeoutMs ?? CHAT_TIMEOUT_MS,
  )) as GenerateContentResponse

  const text = (body.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? '').join('')
  try {
    return { value: JSON.parse(text) as unknown, by: 'gemini' }
  } catch {
    throw new GeminiError('bad_response', 'Gemini returned malformed JSON')
  }
}

// Mel, 2026-10-05 — the same with a photo (a dish to estimate). Claude reads
// it from a folder of its own (removed after); Gemini takes it inline.
export async function generateJsonWithImage(
  prompt: string,
  systemInstruction: string,
  responseSchema: object,
  image: { base64: string; mimeType: string },
  options: { timeoutMs?: number; temperature?: number } & AiRoute = {},
): Promise<{ value: unknown; by: 'claude' | 'gemini' }> {
  // Mel, 2026-10-12: a PDF too (a contract, a ticket) — Claude's Read takes it.
  const file =
    image.mimeType === 'application/pdf'
      ? 'document.pdf'
      : `photo.${image.mimeType === 'image/png' ? 'png' : image.mimeType === 'image/webp' ? 'webp' : 'jpg'}`
  const answer = await viaClaude(options, async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'nexus-photo-'))
    try {
      await writeFile(path.join(dir, file), Buffer.from(image.base64, 'base64'))
      return await runClaude({
        prompt: `${prompt}\n\nThe ${file.endsWith('.pdf') ? 'document' : 'photo'} is the file ${file} in the current directory: read it first.`,
        system: systemInstruction,
        model: options.claude!,
        schema: responseSchema,
        readDir: dir,
        timeoutMs: options.claudeTimeoutMs ?? CLAUDE_MIN_TIMEOUT_MS,
      })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
  if (answer !== undefined) return { value: answer, by: 'claude' }
  const env = parseEnv()
  const body = (await callGemini(
    `models/${env.NEXUS_GEMINI_CHAT_MODEL}:generateContent`,
    {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [
        { role: 'user', parts: [{ inline_data: { mime_type: image.mimeType, data: image.base64 } }, { text: prompt }] },
      ],
      generationConfig: { responseMimeType: 'application/json', responseSchema, temperature: options.temperature ?? 0.2 },
    },
    options.timeoutMs ?? CHAT_TIMEOUT_MS,
  )) as GenerateContentResponse
  const text = (body.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? '').join('')
  try {
    return { value: JSON.parse(text) as unknown, by: 'gemini' }
  } catch {
    throw new GeminiError('bad_response', 'Gemini returned malformed JSON')
  }
}
