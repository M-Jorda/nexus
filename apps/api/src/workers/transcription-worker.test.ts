import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { Job } from 'bullmq'
import type { TranscribeAudioJob } from '@nexus/types'

const update = vi.fn()
const findUnique = vi.fn()
const transcribeAudio = vi.fn()
const sortAdd = vi.fn()
const fsMock = vi.hoisted(() => ({
  mkdir: vi.fn(async () => undefined),
  rename: vi.fn(async () => undefined),
  stat: vi.fn(async () => ({ size: 1234 })),
  unlink: vi.fn(async () => undefined),
}))

vi.mock('node:fs/promises', () => fsMock)
vi.mock('../lib/prisma-client.js', () => ({
  PrismaClient: class {
    note = { update, findUnique }
  },
}))
vi.mock('../services/ai/speech-service.js', () => ({ transcribe: transcribeAudio }))
vi.mock('./queue-registry.js', () => ({
  connection: {},
  RETRY_JOB_OPTIONS: {},
  AI_RETRY_JOB_OPTIONS: { ai: true },
  GEMINI_WORKER_LIMITER: {},
  embeddingQueue: { add: vi.fn() },
  graphQueue: { add: vi.fn() },
  sortQueue: { add: sortAdd },
}))

const { processTranscribeAudioJob, EMPTY_TRANSCRIPT_TEXT, FAILED_TRANSCRIPT_TEXT } =
  await import('./transcription-worker.js')
const { GeminiError } = await import('../services/ai/gemini-client.js')

const NOTE_ID = '6f1f7c1e-8d3b-4a53-9a55-2d0f9f0e6b11'

function job(attemptsMade = 0): Job<TranscribeAudioJob> {
  return {
    attemptsMade,
    opts: { attempts: 5 },
    data: {
      noteId: NOTE_ID,
      userId: '0b8a4b0e-3c1e-4e4a-8f3b-3a1c7c1f2d22',
      audioPath: '/app/uploads/audio/abc.m4a',
    },
    log: vi.fn(),
  } as unknown as Job<TranscribeAudioJob>
}

describe('processTranscribeAudioJob', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    findUnique.mockResolvedValue({ content: '' })
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  it('an empty transcript says so on the note, keeps the audio and skips the AI sort', async () => {
    transcribeAudio.mockResolvedValue('  \n')
    await processTranscribeAudioJob(job())

    expect(fsMock.rename).toHaveBeenCalledWith(
      '/app/uploads/audio/abc.m4a',
      expect.stringMatching(/audio\/empty\/abc\.m4a$/),
    )
    expect(fsMock.unlink).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalledWith({
      where: { id: NOTE_ID },
      data: expect.objectContaining({
        content: EMPTY_TRANSCRIPT_TEXT,
        pendingTranscription: false,
        sortedAt: expect.any(Date),
      }),
    })
    expect(sortAdd).not.toHaveBeenCalled()
  })

  it('a quota error with attempts left is retried and leaves the note pending', async () => {
    const err = new GeminiError('quota', 'Gemini 429')
    transcribeAudio.mockRejectedValue(err)
    await expect(processTranscribeAudioJob(job(1))).rejects.toBe(err)
    expect(update).not.toHaveBeenCalled()
  })

  it('on the last attempt the note says so and the audio is kept', async () => {
    transcribeAudio.mockRejectedValue(new GeminiError('quota', 'Gemini 429'))
    await expect(processTranscribeAudioJob(job(4))).rejects.toBeInstanceOf(GeminiError)
    expect(fsMock.rename).toHaveBeenCalledWith(
      '/app/uploads/audio/abc.m4a',
      expect.stringMatching(/audio\/failed\/abc\.m4a$/),
    )
    expect(update).toHaveBeenCalledWith({
      where: { id: NOTE_ID },
      data: expect.objectContaining({
        content: FAILED_TRANSCRIPT_TEXT,
        pendingTranscription: false,
      }),
    })
  })

  it('a real transcript fills the note and queues the sort', async () => {
    transcribeAudio.mockResolvedValue('Appeler Marc demain')
    await processTranscribeAudioJob(job())
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          content: 'Appeler Marc demain',
          pendingTranscription: false,
        }),
      }),
    )
    expect(sortAdd).toHaveBeenCalledWith('sort-note', { noteId: NOTE_ID }, { ai: true })
    expect(fsMock.unlink).toHaveBeenCalled()
  })

  it("a failed or silent transcription keeps and files the phone's own transcript", async () => {
    findUnique.mockResolvedValue({ content: 'Acheter du pain demain' })
    transcribeAudio.mockRejectedValue(new GeminiError('quota', 'Gemini 429'))
    await expect(processTranscribeAudioJob(job(4))).rejects.toBeInstanceOf(GeminiError)
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          content: 'Acheter du pain demain',
          pendingTranscription: false,
        }),
      }),
    )
    expect(sortAdd).toHaveBeenCalledWith('sort-note', { noteId: NOTE_ID }, { ai: true })
    expect(fsMock.rename).toHaveBeenCalled() // the audio is kept

    vi.clearAllMocks()
    findUnique.mockResolvedValue({ content: 'Appeler Marc' })
    transcribeAudio.mockResolvedValue('  ')
    await processTranscribeAudioJob(job())
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ content: 'Appeler Marc' }) }),
    )
  })

  it("Gemini's transcript replaces the phone's", async () => {
    findUnique.mockResolvedValue({ content: 'appeler carime' })
    transcribeAudio.mockResolvedValue('Appeler Marc')
    await processTranscribeAudioJob(job())
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ content: 'Appeler Marc' }) }),
    )
  })
})
