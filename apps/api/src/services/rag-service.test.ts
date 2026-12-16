import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { PrismaClient } from '@prisma/client'
import { personalize } from '@nexus/types'

const generateEmbedding = vi.fn()
const generateChatCompletion = vi.fn()
const loadHealthData = vi.fn()

vi.mock('./ai/embedding-service.js', () => ({ generateEmbedding }))
vi.mock('./ai/llm-chat-service.js', () => ({ generateChatCompletion }))
vi.mock('./health-context-service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./health-context-service.js')>()),
  loadHealthData,
}))

const { answerQuestion, SYSTEM_INSTRUCTION } = await import('./rag-service.js')

const noHealth = { targets: null, meals: [], weighIns: [], workouts: [], activity: [] }

function prismaWith(notes: Array<{ id: string; content: string; embedding: number[] }>) {
  const noteFindMany = vi.fn(async () => notes)
  const dreamFindMany = vi.fn(async () => [])
  return {
    prisma: {
      note: { findMany: noteFindMany },
      dream: { findMany: dreamFindMany },
    } as unknown as PrismaClient,
    dreamFindMany,
  }
}

describe('answerQuestion', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    generateEmbedding.mockResolvedValue([1, 0])
    generateChatCompletion.mockResolvedValue('Réponse.')
  })

  it('AC6: retrieves notes only (never dreams), embeds the question as a query, cites the notes', async () => {
    loadHealthData.mockResolvedValue(noHealth)
    const { prisma, dreamFindMany } = prismaWith([
      { id: 'n1', content: 'Note proche', embedding: [1, 0] },
      { id: 'n2', content: 'Note éloignée', embedding: [0, 1] },
      { id: 'n3', content: 'Ancien vecteur', embedding: [1, 0, 0] },
    ])

    const result = await answerQuestion(
      prisma,
      'u1',
      'Question ?',
      new Date('2026-09-25T10:00:00Z'),
    )

    expect(dreamFindMany).not.toHaveBeenCalled()
    expect(generateEmbedding).toHaveBeenCalledWith('Question ?', 'query')
    expect(result.sources).toEqual([{ id: 'n1', type: 'note', label: 'Note proche', score: 1 }])
    const [prompt, system] = generateChatCompletion.mock.calls[0] as [string, string]
    // No first name in this profile: the neutral wording (prompt-name.ts).
    expect(system).toBe(personalize(SYSTEM_INSTRUCTION, null))
    expect(prompt).toContain('[1] Note proche')
    expect(prompt).not.toContain('Ancien vecteur')
    expect(prompt).toContain('Date du jour : 2026-09-25')
  })

  it('AC6: answers from health data when no note is relevant', async () => {
    loadHealthData.mockResolvedValue({
      ...noHealth,
      weighIns: [{ date: new Date('2026-09-20T00:00:00Z'), weightKg: 82 }],
    })
    const { prisma } = prismaWith([])

    const result = await answerQuestion(prisma, 'u1', 'Pourquoi mon poids stagne ?')

    expect(result.answer).toBe('Réponse.')
    expect(result.sources).toEqual([])
    const [prompt] = generateChatCompletion.mock.calls[0] as [string]
    expect(prompt).toContain('Aucune note liée à cette question.')
    expect(prompt).toContain('- 2026-09-20 : 82.0 kg')
  })

  it('AC6: does not call the model when there is neither a relevant note nor health data', async () => {
    loadHealthData.mockResolvedValue(noHealth)
    const { prisma } = prismaWith([])

    const result = await answerQuestion(prisma, 'u1', 'Question ?')

    expect(generateChatCompletion).not.toHaveBeenCalled()
    expect(result.sources).toEqual([])
  })
})
