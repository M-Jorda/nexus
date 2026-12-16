import { parseEnv } from '../../config/env.js'

// Story 16.1 / architecture.md "API ↔ Gemini": the one place that talks to
// the Gemini API over HTTP. Only embedding-service.ts and llm-chat-service.ts
// call it, and those only from BullMQ workers — never from a route handler.
// The API key goes in a header and never into an error message or log.

type GeminiErrorKind = 'quota' | 'unavailable' | 'auth' | 'bad_request' | 'bad_response'

export class GeminiError extends Error {
  readonly kind: GeminiErrorKind

  constructor(kind: GeminiErrorKind, message: string) {
    super(message)
    this.name = 'GeminiError'
    this.kind = kind
  }

  // Free-tier quotas are per minute: a 429 clears on its own, as does a 5xx
  // or a network blip — worth BullMQ's backoff. A refused key or a malformed
  // request fails the same way every time.
  get retryable(): boolean {
    return this.kind === 'quota' || this.kind === 'unavailable'
  }
}

function kindForStatus(status: number, body: string): GeminiErrorKind {
  if (status === 429) {
    return 'quota'
  }
  if (status >= 500) {
    return 'unavailable'
  }
  // An invalid key comes back as 400 with reason API_KEY_INVALID, not 401.
  if (status === 401 || status === 403 || body.includes('API_KEY_INVALID')) {
    return 'auth'
  }
  return 'bad_request'
}

// Gemini's error body is `{ error: { status, message } }`; keep a short
// excerpt for the job log. It never echoes the key (sent as a header).
function errorDetail(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { status?: string; message?: string } }
    const detail = [parsed.error?.status, parsed.error?.message].filter(Boolean).join(': ')
    return detail.slice(0, 200)
  } catch {
    return body.slice(0, 200)
  }
}

export async function callGemini(
  path: string,
  payload: unknown,
  timeoutMs: number,
): Promise<unknown> {
  const env = parseEnv()

  let res: Response
  try {
    res = await fetch(`${env.NEXUS_GEMINI_BASE_URL}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.NEXUS_GEMINI_API_KEY },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (err) {
    const reason = err instanceof Error ? err.name : 'network error'
    throw new GeminiError('unavailable', `Gemini request failed: ${reason}`)
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new GeminiError(
      kindForStatus(res.status, body),
      `Gemini ${res.status}: ${errorDetail(body)}`,
    )
  }

  try {
    return await res.json()
  } catch {
    throw new GeminiError('bad_response', 'Gemini returned a malformed response')
  }
}

// Story 16.1 AC5: what the chat shows Mel when an answer finally fails.
export function chatErrorMessage(err: unknown): string {
  if (err instanceof GeminiError) {
    switch (err.kind) {
      case 'quota':
        return "Limite de l'IA atteinte, réessaie dans un moment."
      case 'unavailable':
        return "L'IA ne répond pas pour le moment, réessaie plus tard."
      case 'auth':
        return 'Clé Gemini refusée — vérifie la configuration du serveur.'
      default:
        break
    }
  }
  return "La réponse n'a pas pu être générée."
}

// Anything that isn't a GeminiError (a DB hiccup…) keeps the old behaviour:
// retryable.
export function isRetryable(err: unknown): boolean {
  return !(err instanceof GeminiError) || err.retryable
}
