import { describe, expect, it, vi, beforeEach } from 'vitest'

vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(async () => Buffer.from('fake-audio-bytes')),
}))

vi.mock('../../config/env.js', () => ({
  parseEnv: () => ({ NEXUS_WHISPER_BASE_URL: 'http://whisper-test:9000' }),
}))

const { transcribeAudio } = await import('./whisper-client.js')

describe('transcribeAudio', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('AC2: posts the audio file to /asr and returns the transcribed text', async () => {
    const fetchMock = vi.fn(async (_input: string, _init?: RequestInit) => new Response('Bonjour le monde', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const text = await transcribeAudio('/tmp/some-audio.webm')

    expect(text).toBe('Bonjour le monde')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(url).toBe('http://whisper-test:9000/asr?output=txt&task=transcribe')
    expect(init?.method).toBe('POST')
    expect(init?.body).toBeInstanceOf(FormData)

    // The Whisper container's field name (`audio_file`, not `audio`/`file`)
    // is fixed by its own image, confirmed live during story creation — this
    // is the single most fragile fact in this integration, worth asserting
    // directly rather than only checking "some FormData was sent."
    const form = init?.body as FormData
    const filePart = form.get('audio_file') as File
    expect(filePart).toBeInstanceOf(File)
    expect(filePart.name).toBe('audio.webm')
    expect(filePart.type).toBe('audio/webm')

    // AC3/Review Findings: a hung Whisper container must not stall the job
    // (and, with it, the whole queue) forever — a bounded AbortSignal is required.
    expect(init?.signal).toBeInstanceOf(AbortSignal)
  })

  it('AC3: throws on a non-2xx response, so the caller (BullMQ) can retry', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Internal Server Error', { status: 500, statusText: 'Internal Server Error' })),
    )

    await expect(transcribeAudio('/tmp/some-audio.webm')).rejects.toThrow(/Whisper request failed: 500/)
  })
})
