import { describe, expect, it, vi, beforeEach } from 'vitest'
import { UnrecoverableError, type Job } from 'bullmq'
import { Prisma } from '@prisma/client'
import type { ChatQueryJob } from '@nexus/types'

const update = vi.fn()
const answerQuestion = vi.fn()

vi.mock('../lib/prisma-client.js', () => ({
  PrismaClient: class {
    chatQuery = { update }
  },
}))
vi.mock('../services/rag-service.js', () => ({ answerQuestion }))
vi.mock('./queue-registry.js', () => ({ connection: {} }))

const { processChatQueryJob } = await import('./chat-worker.js')
const { GeminiError } = await import('../services/ai/gemini-client.js')

const CHAT_ID = '6f1f7c1e-8d3b-4a53-9a55-2d0f9f0e6b11'
const USER_ID = '0b8a4b0e-3c1e-4e4a-8f3b-3a1c7c1f2d22'

function job(attemptsMade: number): Job<ChatQueryJob> {
  return {
    data: { chatQueryId: CHAT_ID, userId: USER_ID, question: 'Question ?' },
    attemptsMade,
    opts: { attempts: 5 },
    log: vi.fn(),
  } as unknown as Job<ChatQueryJob>
}

describe('processChatQueryJob', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('stores the answer and its sources', async () => {
    answerQuestion.mockResolvedValue({ answer: 'Oui.', sources: [] })
    await processChatQueryJob(job(0))
    expect(update).toHaveBeenCalledWith({
      where: { id: CHAT_ID },
      data: { answer: 'Oui.', sources: [], status: 'completed' },
    })
  })

  it('does not retry (and re-ask Gemini) when the question was deleted while answering', async () => {
    answerQuestion.mockResolvedValue({ answer: 'Oui.', sources: [] })
    update.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('gone', { code: 'P2025', clientVersion: 'test' }))
    await expect(processChatQueryJob(job(0))).resolves.toBeUndefined()
    expect(answerQuestion).toHaveBeenCalledTimes(1)
  })

  it('AC5: keeps the query pending while a quota error still has retries left', async () => {
    const err = new GeminiError('quota', 'Gemini 429')
    answerQuestion.mockRejectedValue(err)
    await expect(processChatQueryJob(job(1))).rejects.toBe(err)
    expect(update).not.toHaveBeenCalled()
  })

  it('AC5: marks it failed with a French message on the last attempt', async () => {
    answerQuestion.mockRejectedValue(new GeminiError('quota', 'Gemini 429'))
    await expect(processChatQueryJob(job(4))).rejects.toBeInstanceOf(GeminiError)
    expect(update).toHaveBeenCalledWith({
      where: { id: CHAT_ID },
      data: { status: 'failed', error: "Limite de l'IA atteinte, réessaie dans un moment." },
    })
  })

  it('AC4/AC5: a refused key fails at once and is unrecoverable for BullMQ', async () => {
    answerQuestion.mockRejectedValue(new GeminiError('auth', 'Gemini 400'))
    await expect(processChatQueryJob(job(0))).rejects.toBeInstanceOf(UnrecoverableError)
    expect(update).toHaveBeenCalledWith({
      where: { id: CHAT_ID },
      data: {
        status: 'failed',
        error: 'Clé Gemini refusée — vérifie la configuration du serveur.',
      },
    })
  })
})
