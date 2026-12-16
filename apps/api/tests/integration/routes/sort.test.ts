import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

const generateJson = vi.fn()
vi.mock('../../../src/services/ai/llm-chat-service.js', () => ({
  generateJson,
  generateChatCompletion: vi.fn(),
}))

// Story 17.2 — sortNote against the real test Postgres, Gemini mocked.
describe('AI sorting of a note (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let sortNote: typeof import('../../../src/services/sort-service.js').sortNote
  let GeminiError: typeof import('../../../src/services/ai/gemini-client.js').GeminiError

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    ;({ sortNote } = await import('../../../src/services/sort-service.js'))
    ;({ GeminiError } = await import('../../../src/services/ai/gemini-client.js'))
    app = buildApp()
    await app.ready()
    userId = (
      await app.prisma.user.create({
        data: { email: `test-sort-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
  })

  beforeEach(() => {
    generateJson.mockReset()
  })

  afterAll(async () => {
    await app.prisma.aiAction.deleteMany({ where: scopedTo(userId) })
    await app.prisma.fact.deleteMany({ where: scopedTo(userId) })
    await app.prisma.task.deleteMany({ where: scopedTo(userId) })
    await app.prisma.event.deleteMany({ where: scopedTo(userId) })
    await app.prisma.card.deleteMany({ where: scopedTo(userId) })
    await app.prisma.place.deleteMany({ where: scopedTo(userId) })
    await app.prisma.person.deleteMany({ where: scopedTo(userId) })
    await app.prisma.note.deleteMany({ where: scopedTo(userId) })
    await app.prisma.user.delete({ where: { id: userId } })
    await app.close()
  })

  it('Mel 2026-10-12: a note the phone sorted (Gemini, the PC away) is filed with its ids — no model asked, nothing twice', async () => {
    const headers = { authorization: `Bearer ${app.jwt.sign({ sub: userId, type: 'access' })}` }
    const noteId = randomUUID()
    const ids = { task: randomUUID(), adopted: randomUUID(), event: randomUUID(), person: randomUUID(), fact: randomUUID() }
    const op = (entityType: string, entityId: string, payload: Record<string, unknown>) => ({
      idempotencyKey: randomUUID(),
      operationType: 'create',
      entityType,
      entityId,
      payload,
      clientTimestamp: new Date().toISOString(),
    })
    // The phone's copy of one task, edited and sent before its note.
    await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers,
      payload: { operations: [op('task', ids.adopted, { title: 'Réserver le resto (modifié)' })] },
    })
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers,
      payload: {
        operations: [
          op('note', noteId, {
            content: 'Demain appeler Paul. Réserver le resto. Dîner chez Inès vendredi. Inès part à Lyon en mars.',
            sortedHere: {
              result: {
                tasks: [
                  { title: 'Appeler Paul', dueDate: '2026-10-13', dueTime: null, battle: null },
                  { title: 'Réserver le resto', dueDate: null, dueTime: null, battle: null },
                ],
                events: [{ title: 'Dîner chez Inès', date: '2026-10-16', startTime: null, endTime: null, place: null }],
                personFacts: [{ person: 'Inès', fact: 'Part à Lyon en mars' }],
                birthdays: [],
                places: [],
                cards: [],
                applications: [],
                recipes: [],
              },
              ids: {
                tasks: [ids.task, ids.adopted],
                events: [ids.event],
                facts: [ids.fact],
                people: { Inès: ids.person },
              },
            },
          }),
        ],
      },
    })
    expect(res.json().data.results[0]).toMatchObject({ success: true })
    expect(await app.prisma.task.findUnique({ where: { id: ids.task } })).toMatchObject({
      title: 'Appeler Paul',
      origin: 'ai',
      sourceNoteId: noteId,
    })
    // Adopted, not created twice: Mel's edit kept, the AI's links added.
    expect(await app.prisma.task.findUnique({ where: { id: ids.adopted } })).toMatchObject({
      title: 'Réserver le resto (modifié)',
      origin: 'ai',
      sourceNoteId: noteId,
    })
    expect(await app.prisma.task.count({ where: { sourceNoteId: noteId } })).toBe(2)
    expect(await app.prisma.event.findUnique({ where: { id: ids.event } })).toMatchObject({ title: 'Dîner chez Inès' })
    expect(await app.prisma.person.findUnique({ where: { id: ids.person } })).toMatchObject({ name: 'Inès' })
    expect(await app.prisma.fact.findUnique({ where: { id: ids.fact } })).toMatchObject({
      personId: ids.person,
      text: 'Part à Lyon en mars',
    })
    expect(await app.prisma.aiAction.count({ where: { sourceNoteId: noteId } })).toBe(5)
    expect((await app.prisma.note.findUnique({ where: { id: noteId } }))?.sortedAt).not.toBeNull()
    // The PC's own sort finds it done: no model asked.
    expect(await sortNote(app.prisma as never, noteId)).toBe('already_sorted')
    expect(generateJson).not.toHaveBeenCalled()
    await app.prisma.syncOperation.deleteMany({ where: scopedTo(userId) })
    await app.prisma.aiAction.deleteMany({ where: scopedTo(userId) })
    await app.prisma.fact.deleteMany({ where: scopedTo(userId) })
    await app.prisma.task.deleteMany({ where: scopedTo(userId) })
    await app.prisma.event.deleteMany({ where: scopedTo(userId) })
    await app.prisma.person.deleteMany({ where: scopedTo(userId) })
    await app.prisma.note.deleteMany({ where: scopedTo(userId) })
  })

  it('Mel 2026-10-06: what takes place on a date goes to the calendar, not the tasks — and can be undone', async () => {
    const note = await app.prisma.note.create({
      data: {
        userId,
        content:
          'Ce vendredi, on fait le dîner au Bistrot chez Alex et Sam. Ajoute au calendrier, le 7 novembre, il y a Festival Tech au Palais des Congrès de Lyon.',
        createdAt: new Date('2026-10-06T19:27:00Z'),
      },
    })
    generateJson.mockResolvedValue({
      tasks: [],
      events: [
        { title: 'Dîner au Bistrot chez Alex et Sam', date: '2026-10-09', place: 'Bistrot' },
        {
          title: 'Festival Tech',
          date: '2026-11-07',
          startTime: '10:00',
          endTime: '09:00',
          endDate: '2026-11-08',
          place: 'Palais des Congrès, Lyon',
        },
        { title: 'Sans date', date: 'vendredi' },
      ],
    })

    expect(await sortNote(app.prisma, note.id)).toBe('sorted')
    const [, instruction] = generateJson.mock.calls[0] as [string, string]
    expect(instruction).toContain('- events :')

    const events = await app.prisma.event.findMany({ where: { userId }, orderBy: { date: 'asc' } })
    expect(
      events.map((event) => ({
        title: event.title,
        date: event.date.toISOString().slice(0, 10),
        startTime: event.startTime,
        endTime: event.endTime,
        endDate: event.endDate?.toISOString().slice(0, 10) ?? null,
        description: event.description,
        allDay: event.allDay,
        kind: event.kind,
      })),
    ).toEqual([
      {
        title: 'Dîner au Bistrot chez Alex et Sam',
        date: '2026-10-09',
        startTime: null,
        endTime: null,
        endDate: null,
        description: 'Bistrot',
        allDay: true,
        kind: 'event',
      },
      {
        title: 'Festival Tech',
        date: '2026-11-07',
        startTime: '10:00',
        // An end before the start is dropped, not the event.
        endTime: null,
        endDate: '2026-11-08',
        description: 'Palais des Congrès, Lyon',
        allDay: false,
        kind: 'event',
      },
    ])
    expect(await app.prisma.task.count({ where: { userId, sourceNoteId: note.id } })).toBe(0)

    const log = await app.prisma.aiAction.findMany({
      where: { userId, sourceNoteId: note.id },
      orderBy: { createdAt: 'asc' },
    })
    expect(log.map((row) => row.summary)).toEqual([
      'Événement : Dîner au Bistrot chez Alex et Sam (ven. 9 oct.)',
      'Événement : Festival Tech (sam. 7 nov. 10h00)',
    ])

    const { undo } = await import('../../../src/services/ai-action-service.js')
    await undo(app, userId, log[0]!.id)
    expect(await app.prisma.event.count({ where: { id: log[0]!.entityId } })).toBe(0)
    expect(await app.prisma.event.count({ where: { id: log[1]!.entityId } })).toBe(1)

    // The next tests read the whole log: leave none of this behind.
    await app.prisma.aiAction.deleteMany({ where: { userId, sourceNoteId: note.id } })
    await app.prisma.event.deleteMany({ where: scopedTo(userId) })
    await app.prisma.note.delete({ where: { id: note.id } })
  })

  it('files a dictation into tasks, facts, persons, a birthday, a place and cards — once', async () => {
    const julie = await app.prisma.person.create({
      data: { userId, name: 'Julie Martin', birthday: '01-01' },
    })
    const note = await app.prisma.note.create({
      data: {
        userId,
        content:
          "Rappelle-moi d'envoyer le CV à Acme avant vendredi. Julie part à Lyon en mars, son anniversaire c'est le 14 mars. Marc m'a conseillé le café Lomi. J'ai enfin compris les closures. À l'école, useEffect tournait en boucle.",
        createdAt: new Date('2026-09-25T08:00:00Z'),
      },
    })
    generateJson.mockResolvedValue({
      tasks: [{ title: 'Envoyer le CV à Acme', dueDate: '2026-10-01', dueTime: null }],
      personFacts: [
        { person: 'Julie', fact: 'Part à Lyon en mars' },
        { person: 'Marc', fact: 'Conseille le café Lomi' },
      ],
      birthdays: [{ person: 'Julie', birthday: '03-14' }],
      places: [{ name: 'Café Central', address: null, facts: ['Conseillé par Marc'] }],
      cards: [
        { kind: 'notion', title: 'Closures', body: 'Une fonction garde accès à son scope.' },
        {
          kind: 'stumble',
          title: 'useEffect en boucle',
          body: 'Dépendance recréée',
          problem: 'Boucle infinie',
          context: 'school',
        },
      ],
    })

    expect(await sortNote(app.prisma, note.id)).toBe('sorted')

    const [prompt, instruction] = generateJson.mock.calls[0] as [string, string]
    expect(prompt).toContain('vendredi 25 septembre 2026 (2026-09-25')
    expect(instruction).toContain('« je », « moi »')

    const task = await app.prisma.task.findFirstOrThrow({ where: { userId } })
    expect(task).toMatchObject({
      title: 'Envoyer le CV à Acme',
      origin: 'ai',
      sourceNoteId: note.id,
    })
    expect(task.dueDate?.toISOString().slice(0, 10)).toBe('2026-10-01')

    // "Julie" matched the existing "Julie Martin"; Marc is new.
    const julieFacts = await app.prisma.fact.findMany({ where: { personId: julie.id } })
    expect(julieFacts.map((f) => f.text)).toEqual(['Part à Lyon en mars'])
    expect((await app.prisma.person.findUniqueOrThrow({ where: { id: julie.id } })).birthday).toBe(
      '03-14',
    )
    const karim = await app.prisma.person.findFirstOrThrow({ where: { userId, name: 'Marc' } })
    expect(await app.prisma.fact.count({ where: { personId: karim.id } })).toBe(1)

    const place = await app.prisma.place.findFirstOrThrow({ where: { userId } })
    expect(place).toMatchObject({ name: 'Café Central', origin: 'ai' })
    expect(await app.prisma.card.count({ where: { userId } })).toBe(2)

    const log = await app.prisma.aiAction.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    })
    expect(log.map((row) => row.summary)).toEqual([
      'Tâche : Envoyer le CV à Acme (jeu. 1 oct.)',
      'Julie Martin : Part à Lyon en mars',
      'Nouvelle personne : Marc',
      'Marc : Conseille le café Lomi',
      'Anniversaire de Julie Martin : 14 mars',
      'Nouveau lieu : Café Central',
      'Café Central : Conseillé par Marc',
      'Fiche : Closures',
      'Blocage de code : useEffect en boucle',
    ])
    expect(log.find((row) => row.action === 'set_birthday')?.snapshot).toEqual({
      birthday: '01-01',
    })
    expect(log.every((row) => row.sourceNoteId === note.id && row.status === 'applied')).toBe(true)

    // The note is untouched and marked sorted; a second run changes nothing.
    const after = await app.prisma.note.findUniqueOrThrow({ where: { id: note.id } })
    expect(after.content).toBe(note.content)
    expect(after.sortedAt).not.toBeNull()
    expect(await sortNote(app.prisma, note.id)).toBe('already_sorted')
    expect(generateJson).toHaveBeenCalledTimes(1)
    expect(await app.prisma.aiAction.count({ where: { userId } })).toBe(9)
  })

  it('skips a note still waiting for its transcription', async () => {
    const note = await app.prisma.note.create({
      data: { userId, content: '', pendingTranscription: true },
    })
    expect(await sortNote(app.prisma, note.id)).toBe('skipped')
    expect(generateJson).not.toHaveBeenCalled()
    expect(
      (await app.prisma.note.findUniqueOrThrow({ where: { id: note.id } })).sortedAt,
    ).toBeNull()
  })

  it('leaves the note unsorted when Gemini is over quota, so the retry can sort it', async () => {
    const note = await app.prisma.note.create({
      data: { userId, content: 'Acheter du pain demain' },
    })
    generateJson.mockRejectedValue(new GeminiError('quota', 'Gemini 429'))
    await expect(sortNote(app.prisma, note.id)).rejects.toMatchObject({ kind: 'quota' })
    expect(
      (await app.prisma.note.findUniqueOrThrow({ where: { id: note.id } })).sortedAt,
    ).toBeNull()

    generateJson.mockResolvedValue({ tasks: [{ title: 'Acheter du pain', dueDate: '2026-09-26' }] })
    expect(await sortNote(app.prisma, note.id)).toBe('sorted')
    expect(await app.prisma.task.count({ where: { userId, sourceNoteId: note.id } })).toBe(1)
  })
})
