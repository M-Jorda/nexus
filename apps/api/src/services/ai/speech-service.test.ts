import { beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({
  NEXUS_GEMINI_API_KEY: 'fake-key',
  NEXUS_GEMINI_BASE_URL: 'https://gemini.test/v1beta',
  NEXUS_GEMINI_CHAT_MODEL: 'chat-model',
  NEXUS_TRANSCRIPTION_PROVIDER: 'gemini' as 'gemini' | 'whisper',
}))
const whisper = vi.hoisted(() => vi.fn(async () => 'via whisper'))

vi.mock('../../config/env.js', () => ({ parseEnv: () => env }))
vi.mock('./whisper-client.js', () => ({ transcribeAudio: whisper }))
vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(async () => Buffer.from('audio-bytes')),
  stat: vi.fn(async () => ({ size: 1000 })),
}))

const { transcribe } = await import('./speech-service.js')

function answer(text: string): Response {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), {
    status: 200,
  })
}

describe('transcribe', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
    whisper.mockClear()
    env.NEXUS_TRANSCRIPTION_PROVIDER = 'gemini'
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  it('sends an .m4a to Gemini as audio/mp4 and returns the transcript', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      answer(" Ce soir je vais chez l'ami de Camille. "),
    )
    vi.stubGlobal('fetch', fetchMock)

    expect(await transcribe('/uploads/abc.m4a')).toBe("Ce soir je vais chez l'ami de Camille.")
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      contents: Array<{ parts: Array<{ inlineData: { mimeType: string; data: string } }> }>
    }
    expect(body.contents[0]?.parts[0]?.inlineData).toEqual({
      mimeType: 'audio/mp4',
      data: Buffer.from('audio-bytes').toString('base64'),
    })
    expect(whisper).not.toHaveBeenCalled()
  })

  it('maps the "(vide)" marker to an empty transcript', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer('(vide)')),
    )
    expect(await transcribe('/uploads/abc.m4a')).toBe('')
  })

  it('falls back to Whisper when Gemini refuses the request for good', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"error":{"message":"bad audio"}}', { status: 400 })),
    )
    expect(await transcribe('/uploads/abc.m4a')).toBe('via whisper')
    expect(await transcribe('/uploads/abc.webm')).toBe('via whisper')
  })

  it('falls back to Whisper on a quota error too (Mel, 2026-09-25)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 429 })),
    )
    expect(await transcribe('/uploads/abc.m4a')).toBe('via whisper')
  })

  it('surfaces the Gemini error (retryable) only when Whisper fails too', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 429 })),
    )
    whisper.mockRejectedValueOnce(new Error('whisper down'))
    await expect(transcribe('/uploads/abc.m4a')).rejects.toMatchObject({ kind: 'quota' })
  })

  it('uses Whisper only when the provider is set to whisper', async () => {
    env.NEXUS_TRANSCRIPTION_PROVIDER = 'whisper'
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    expect(await transcribe('/uploads/abc.m4a')).toBe('via whisper')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
