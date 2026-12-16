import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./ai/llm-chat-service.js', () => ({ generateJson: vi.fn() }))
vi.mock('../lib/user-name.js', () => ({ userFirstName: vi.fn(async () => 'Mel'), userAppLocale: vi.fn(async () => null) }))
vi.mock('../workers/queue-registry.js', () => {
  const queue = { add: vi.fn(async () => undefined) }
  return { RETRY_JOB_OPTIONS: {}, embeddingQueue: queue, graphQueue: queue, maintenanceQueue: queue }
})

const { generateJson } = await import('./ai/llm-chat-service.js')
const { classifyNotes, reviewFiches } = await import('./note-genre-service.js')
const { parseFileNoteReply, ficheAction } = await import('@nexus/types')

const USER = 'user-1'
const GENRE = '33333333-3333-4333-8333-333333333333'

interface Row {
  id: string
  userId: string
  content: string
  tags: string[]
  language: string | null
  pendingTranscription: boolean
  importance: string | null
  importanceBy: string | null
  genreId: string | null
  genreProposal: unknown
  classifiedAt: Date | null
  sortedAt: Date | null
  archivedAt: Date | null
  sourceIds: string[]
  createdAt: Date
  updatedAt: Date
}

type Where = Record<string, unknown>

// Just the filters classifyNotes uses.
function matches(row: Row, where: Where): boolean {
  return Object.entries(where).every(([key, wanted]) => {
    if (key === 'NOT') return !matches(row, wanted as Where)
    if (key === 'OR') return (wanted as Where[]).some((other) => matches(row, other))
    if (wanted && typeof wanted === 'object' && 'startsWith' in wanted) {
      return String((row as unknown as Record<string, unknown>)[key]).startsWith((wanted as { startsWith: string }).startsWith)
    }
    if (wanted && typeof wanted === 'object' && 'in' in wanted) {
      return (wanted as { in: unknown[] }).in.includes((row as unknown as Record<string, unknown>)[key])
    }
    if (key === 'sourceIds') return (row.sourceIds.length === 0) === (wanted as { isEmpty: boolean }).isEmpty
    return (row as unknown as Record<string, unknown>)[key] === wanted
  })
}

function fakePrisma(initial: Array<Partial<Row> & { id: string; content: string }>) {
  let clock = Date.parse('2026-10-17T08:00:00Z')
  const tick = () => new Date((clock += 1_000))
  const notes = new Map<string, Row>()
  for (const note of initial) {
    const at = tick()
    notes.set(note.id, {
      userId: USER,
      tags: [],
      language: null,
      pendingTranscription: false,
      importance: null,
      importanceBy: null,
      genreId: null,
      genreProposal: null,
      classifiedAt: null,
      sortedAt: null,
      archivedAt: null,
      sourceIds: [],
      createdAt: at,
      updatedAt: at,
      ...note,
    })
  }
  let created = 0
  const apply = (row: Row, data: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(data)) {
      if (key === 'sourceIds' && value && typeof value === 'object' && 'push' in value) {
        row.sourceIds = [...row.sourceIds, (value as { push: string }).push]
      } else {
        ;(row as unknown as Record<string, unknown>)[key] = value
      }
    }
    row.updatedAt = tick()
  }
  return {
    notes,
    prisma: {
      noteGenre: {
        findMany: async () => [{ id: GENRE, name: 'Vie perso', description: 'Ma vie', status: 'active', color: 'amber' }],
        findFirst: async () => null,
        count: async () => 1,
        create: async () => ({ id: 'new-genre' }),
      },
      note: {
        findMany: async ({
          where,
          orderBy,
          take,
        }: {
          where: Where
          orderBy?: Record<string, 'asc' | 'desc'>
          take?: number
        }) => {
          const [key, direction] = Object.entries(orderBy ?? { createdAt: 'asc' })[0]!
          const rows = [...notes.values()]
            .filter((row) => matches(row, where))
            .sort((a, b) => {
              const diff =
                (a as unknown as Record<string, Date>)[key]!.getTime() -
                (b as unknown as Record<string, Date>)[key]!.getTime()
              return direction === 'asc' ? diff : -diff
            })
          return rows.slice(0, take ?? rows.length).map((row) => ({ ...row }))
        },
        update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          apply(notes.get(where.id)!, data)
          return notes.get(where.id)
        },
        create: async ({ data }: { data: Record<string, unknown> }) => {
          created += 1
          const at = tick()
          const row = { id: `fiche-${created}`, createdAt: at, updatedAt: at, archivedAt: null, ...data } as Row
          notes.set(row.id, row)
          return row
        },
      },
    },
  }
}

const answer = (fields: Record<string, unknown>) => ({
  importance: 'normal',
  genreId: GENRE,
  sure: true,
  alternatives: [],
  newGenreName: '',
  newGenreDescription: '',
  fiche: 'none',
  ficheId: '',
  ficheText: '',
  ...fields,
})

describe('classifyNotes — fiches (Mel, 2026-10-17)', () => {
  beforeEach(() => {
    vi.mocked(generateJson).mockReset()
  })

  it('writes a fiche for a new note, completes it with a related one, and leaves a task note as it is', async () => {
    const { prisma, notes } = fakePrisma([
      { id: 'n1', content: 'Long texte sur mon idée de potager sur le balcon…' },
      { id: 'n2', content: 'Pour le potager : penser aux tomates cerises, plein sud.' },
      { id: 'n3', content: 'Appeler le dentiste demain à 9 h' },
    ])
    vi.mocked(generateJson)
      .mockResolvedValueOnce(answer({ importance: 'high', fiche: 'new', ficheText: 'Potager du balcon\n- Idée : …' }))
      .mockResolvedValueOnce(
        answer({ fiche: 'merge', ficheId: 'fiche-1', ficheText: 'Potager du balcon\n- Idée : …\n- Tomates cerises, plein sud' }),
      )
      .mockResolvedValueOnce(answer({ importance: 'app', genreId: '' }))

    expect(await classifyNotes(prisma as never, USER)).toBe(3)

    const fiche = notes.get('fiche-1')!
    expect(fiche.content).toBe('Potager du balcon\n- Idée : …\n- Tomates cerises, plein sud')
    expect(fiche.sourceIds).toEqual(['n1', 'n2'])
    // The AI gives no star (Mel, 2026-11-02); never sorted (no task made twice).
    expect(fiche.importance).toBe('normal')
    expect(fiche.sortedAt).not.toBeNull()
    expect(fiche.genreId).toBe(GENRE)
    // Mel's notes go « Pour NEXUS », their text untouched.
    for (const id of ['n1', 'n2']) {
      expect(notes.get(id)).toMatchObject({ importance: 'app', importanceBy: 'ai' })
      expect(notes.get(id)!.classifiedAt).not.toBeNull()
    }
    expect(notes.get('n1')!.content).toBe('Long texte sur mon idée de potager sur le balcon…')
    // A note only for the app: no fiche.
    expect(notes.get('n3')).toMatchObject({ importance: 'app', genreId: null })
    expect([...notes.keys()].filter((id) => id.startsWith('fiche-'))).toEqual(['fiche-1'])
    // The second note was asked with the first one's fiche in view.
    expect(vi.mocked(generateJson).mock.calls[1]![0]).toContain('fiche-1')
  })

  it('keeps an answer to the app (marked by Mel) as it is, without a fiche', async () => {
    const { prisma, notes } = fakePrisma([
      { id: 'n1', content: 'Examen : bonne journée', importance: 'app', importanceBy: 'mel' },
    ])
    vi.mocked(generateJson).mockResolvedValueOnce(answer({ fiche: 'new', ficheText: 'Journée' }))
    await classifyNotes(prisma as never, USER)
    expect(notes.size).toBe(1)
    expect(notes.get('n1')).toMatchObject({ importance: 'app', importanceBy: 'mel' })
  })

  // Mel, 2026-10-21: « Normale » or a star chosen by Mel no longer stops the
  // fiche; a list continued by a later note is completed.
  it('sums up a note whose importance Mel chose, and completes the list with the next one', async () => {
    const { prisma, notes } = fakePrisma([
      { id: 'n1', content: 'Liste de course : poulet, skyr', importance: 'normal', importanceBy: 'mel' },
      { id: 'n2', content: 'lessive, tomates', importance: 'high', importanceBy: 'mel' },
    ])
    vi.mocked(generateJson)
      .mockResolvedValueOnce(answer({ importance: 'app', fiche: 'new', ficheText: 'Liste de courses\n- poulet\n- skyr' }))
      .mockResolvedValueOnce(
        answer({
          importance: 'app',
          fiche: 'merge',
          ficheId: 'fiche-1',
          ficheText: 'Liste de courses\n- poulet\n- skyr\n- lessive\n- tomates',
        }),
      )

    expect(await classifyNotes(prisma as never, USER)).toBe(2)

    const fiche = notes.get('fiche-1')!
    expect(fiche.sourceIds).toEqual(['n1', 'n2'])
    expect(fiche.content).toContain('tomates')
    // Mel's own importance wins over the AI's, and the star goes to the fiche.
    expect(fiche.importance).toBe('high')
    for (const id of ['n1', 'n2']) expect(notes.get(id)).toMatchObject({ importance: 'app', importanceBy: 'ai' })
  })

  it('shows a fiche even when the AI reads its notes as for the app', async () => {
    const { prisma, notes } = fakePrisma([
      { id: 'n1', content: 'Idée pour NEXUS : un mode sombre' },
      { id: 'n2', content: 'Le mode sombre devrait suivre le téléphone' },
    ])
    vi.mocked(generateJson)
      .mockResolvedValueOnce(answer({ importance: 'app', fiche: 'new', ficheText: 'Mode sombre' }))
      .mockResolvedValueOnce(
        answer({ importance: 'app', fiche: 'merge', ficheId: 'fiche-1', ficheText: 'Mode sombre\n- suit le téléphone' }),
      )
    await classifyNotes(prisma as never, USER)
    expect(notes.get('fiche-1')!.importance).toBe('normal')
  })
})

describe('ficheAction', () => {
  const verdict = (fields: Record<string, unknown>) => parseFileNoteReply(answer(fields), 'n1')

  it('makes a new fiche when the one to complete is unknown', () => {
    expect(ficheAction(verdict({ fiche: 'merge', ficheId: 'ghost', ficheText: 'T' }), [{ id: 'f1' }], null)).toEqual({
      kind: 'new',
      text: 'T',
      importance: 'normal',
    })
  })

  it('makes none without text', () => {
    expect(ficheAction(verdict({ fiche: 'new', ficheText: '  ' }), [], null)).toEqual({ kind: 'none' })
  })

  it('refuses a malformed answer', () => {
    expect(() => parseFileNoteReply(answer({ fiche: 'maybe' }), 'n1')).toThrow()
  })
})

// Mel, 2026-10-21 — « Halloween, je veux le voir, car à venir ».
describe('reviewFiches', () => {
  beforeEach(() => {
    vi.mocked(generateJson).mockReset()
  })

  it("judges the AI's fiches again with today's date, never one Mel set", async () => {
    const { prisma, notes } = fakePrisma([
      { id: 'n1', content: 'Soirée Halloween', importance: 'app', importanceBy: 'ai' },
      { id: 'f1', content: 'Soirée Halloween\n- 30 octobre', importance: 'app', importanceBy: 'ai', sourceIds: ['n1'] },
      { id: 'f2', content: 'Mon idée', importance: 'normal', importanceBy: 'mel', sourceIds: ['n2'] },
    ])
    vi.mocked(generateJson).mockResolvedValueOnce({ notes: [{ id: 'f1', importance: 'normal' }] })
    expect(await reviewFiches(prisma as never, USER)).toBe(1)
    expect(notes.get('f1')).toMatchObject({ importance: 'normal', importanceBy: 'ai' })
    expect(notes.get('f2')).toMatchObject({ importance: 'normal', importanceBy: 'mel' })
    // Only the AI's fiches were asked about, with today's date.
    const asked = vi.mocked(generateJson).mock.calls[0]![0] as string
    expect(asked).toContain('f1')
    expect(asked).not.toContain('f2')
    expect(asked).toMatch(/Today is \d{4}-\d{2}-\d{2}/)
    // Its « ce soir » is read from the day its note was written.
    expect(asked).toContain('--- f1 --- (from a note written on Saturday 2026-10-17)')
  })
})
