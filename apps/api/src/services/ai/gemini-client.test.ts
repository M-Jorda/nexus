import { describe, expect, it, vi, beforeEach } from 'vitest'

const FAKE_KEY = 'fake-key-never-real'

vi.mock('../../config/env.js', () => ({
  parseEnv: () => ({
    NEXUS_GEMINI_API_KEY: 'fake-key-never-real',
    NEXUS_GEMINI_BASE_URL: 'https://gemini.test/v1beta',
    NEXUS_GEMINI_CHAT_MODEL: 'chat-model',
    NEXUS_GEMINI_EMBEDDING_MODEL: 'embed-model',
    NEXUS_GEMINI_EMBEDDING_DIMS: 768,
  }),
}))

const { GeminiError, callGemini, chatErrorMessage, isRetryable } =
  await import('./gemini-client.js')
const { generateEmbedding } = await import('./embedding-service.js')
const { generateChatCompletion } = await import('./llm-chat-service.js')

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function errorFor(response: Response): Promise<InstanceType<typeof GeminiError>> {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response),
  )
  try {
    await callGemini('models/x:embedContent', {}, 1000)
  } catch (err) {
    return err as InstanceType<typeof GeminiError>
  }
  throw new Error('expected a GeminiError')
}

describe('callGemini', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  it('AC2: sends the key as a header, never in the URL, with a bounded timeout', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse({ ok: true }))
    vi.stubGlobal('fetch', fetchMock)

    await callGemini('models/x:embedContent', { a: 1 }, 1000)

    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(url).toBe('https://gemini.test/v1beta/models/x:embedContent')
    expect(url).not.toContain(FAKE_KEY)
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe(FAKE_KEY)
    expect(init?.signal).toBeInstanceOf(AbortSignal)
  })

  it('AC4: classifies failures — 429 quota and 5xx retryable, bad key and bad request not', async () => {
    const quota = await errorFor(
      jsonResponse({ error: { status: 'RESOURCE_EXHAUSTED', message: 'quota' } }, 429),
    )
    expect(quota.kind).toBe('quota')
    expect(quota.retryable).toBe(true)

    const down = await errorFor(new Response('oops', { status: 503 }))
    expect(down.kind).toBe('unavailable')
    expect(down.retryable).toBe(true)

    const badKey = await errorFor(
      jsonResponse(
        {
          error: {
            status: 'INVALID_ARGUMENT',
            message: 'API key not valid',
            details: [{ reason: 'API_KEY_INVALID' }],
          },
        },
        400,
      ),
    )
    expect(badKey.kind).toBe('auth')
    expect(badKey.retryable).toBe(false)

    const forbidden = await errorFor(new Response('', { status: 403 }))
    expect(forbidden.kind).toBe('auth')

    const badRequest = await errorFor(
      jsonResponse({ error: { status: 'INVALID_ARGUMENT', message: 'empty text' } }, 400),
    )
    expect(badRequest.kind).toBe('bad_request')
    expect(badRequest.retryable).toBe(false)
  })

  it('AC4: a network failure or timeout is retryable and never leaks the key', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new DOMException(`timed out calling ?key=${FAKE_KEY}`, 'TimeoutError')
      }),
    )
    const err = await callGemini('models/x:embedContent', {}, 1000).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(GeminiError)
    expect((err as InstanceType<typeof GeminiError>).kind).toBe('unavailable')
    expect((err as Error).message).not.toContain(FAKE_KEY)
  })

  it('AC5: maps errors to French chat messages and keeps non-Gemini errors retryable', () => {
    expect(chatErrorMessage(new GeminiError('quota', 'x'))).toBe(
      "Limite de l'IA atteinte, réessaie dans un moment.",
    )
    expect(chatErrorMessage(new GeminiError('auth', 'x'))).toContain('Clé Gemini refusée')
    expect(chatErrorMessage(new Error('db down'))).toBe("La réponse n'a pas pu être générée.")
    expect(isRetryable(new Error('db down'))).toBe(true)
    expect(isRetryable(new GeminiError('bad_request', 'x'))).toBe(false)
  })
})

describe('generateEmbedding', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  it('AC2: embeds documents and queries with their task prefixes at the configured size', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse({ embedding: { values: [0.1, 0.2] } }),
    )
    vi.stubGlobal('fetch', fetchMock)

    expect(await generateEmbedding('ma note')).toEqual([0.1, 0.2])
    await generateEmbedding('ma question', 'query')

    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(url).toBe('https://gemini.test/v1beta/models/embed-model:embedContent')
    const doc = JSON.parse(String(init?.body)) as {
      content: { parts: Array<{ text: string }> }
      outputDimensionality: number
    }
    expect(doc.content.parts[0]?.text).toBe('title: none | text: ma note')
    expect(doc.outputDimensionality).toBe(768)
    const query = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)) as {
      content: { parts: Array<{ text: string }> }
    }
    expect(query.content.parts[0]?.text).toBe('task: search result | query: ma question')
  })

  it('AC2: an empty embedding is a bad response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ embedding: { values: [] } })),
    )
    await expect(generateEmbedding('x')).rejects.toMatchObject({ kind: 'bad_response' })
  })
})

describe('generateChatCompletion', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  it('AC3: sends the system instruction and the prompt, returns the joined trimmed text', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse({
        candidates: [{ content: { parts: [{ text: ' Bonjour ' }, { text: 'Mel. ' }] } }],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    expect(await generateChatCompletion('question', 'consigne')).toBe('Bonjour Mel.')

    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(url).toBe('https://gemini.test/v1beta/models/chat-model:generateContent')
    const body = JSON.parse(String(init?.body)) as {
      systemInstruction: { parts: Array<{ text: string }> }
      contents: Array<{ role: string; parts: Array<{ text: string }> }>
    }
    expect(body.systemInstruction.parts[0]?.text).toBe('consigne')
    expect(body.contents[0]).toEqual({ role: 'user', parts: [{ text: 'question' }] })
  })

  it('AC3: a blocked prompt or an empty answer is a bad response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ promptFeedback: { blockReason: 'SAFETY' } })),
    )
    await expect(generateChatCompletion('q', 's')).rejects.toMatchObject({ kind: 'bad_response' })

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [] } }] }),
      ),
    )
    await expect(generateChatCompletion('q', 's')).rejects.toMatchObject({ kind: 'bad_response' })
  })
})
