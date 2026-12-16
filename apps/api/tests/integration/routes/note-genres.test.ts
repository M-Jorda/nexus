import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

// Mel, 2026-10-05 — Esprit's genres. The AI stands in: the first set is
// fixed; a note's verdict is read from a marker in its text —
// [sure:Genre], [unsure:Genre|Other], [new:Name], [app]. Mel, 2026-10-17 —
// one note at a time, with its fiche: none, unless [fiche] (a new one) or
// [merge] (the first fiche shown, completed).
const generateJson = vi.fn(async (prompt: string) => {
  if (prompt.includes('Propose 4 to 8')) {
    return {
      genres: [
        { name: 'Vie perso', description: 'Ce que Mel vit et ressent.' },
        { name: 'Idées de dev', description: 'Les idées de projets et de code.' },
      ],
    }
  }
  const ids = new Map<string, string>()
  for (const match of prompt.matchAll(/^- ([0-9a-f-]{36}): ([^—]+) —/gm)) ids.set(match[2]!.trim(), match[1]!)
  const verdictOf = (id: string, text: string) => {
    const base = { id, importance: 'normal', genreId: '', sure: false, alternatives: [] as string[], newGenreName: '', newGenreDescription: '' }
    const sure = /\[sure:([^\]]+)\]/.exec(text)
    const unsure = /\[unsure:([^|]+)\|([^\]]+)\]/.exec(text)
    const fresh = /\[new:([^\]]+)\]/.exec(text)
    if (sure) return { ...base, importance: 'high', genreId: ids.get(sure[1]!) ?? '', sure: true }
    if (unsure) return { ...base, genreId: ids.get(unsure[1]!) ?? '', alternatives: [ids.get(unsure[2]!) ?? ''] }
    if (fresh) return { ...base, newGenreName: fresh[1]!, newGenreDescription: 'Nouveau.' }
    return { ...base, importance: 'app' }
  }
  const one = /New note written by [^\n]*:\n--- ([0-9a-f-]{36}) ---\n(.*)/.exec(prompt)
  if (!one) return { notes: [] }
  const [id, text] = [one[1]!, one[2]!]
  const { id: _id, ...verdict } = verdictOf(id, text)
  const firstFiche = /fiches so far[^\n]*\n--- ([0-9a-f-]{36})/.exec(prompt)?.[1] ?? ''
  const fiche = text.includes('[fiche]')
    ? { fiche: 'new', ficheId: '', ficheText: `Fiche — ${text}` }
    : text.includes('[merge]')
      ? { fiche: 'merge', ficheId: firstFiche, ficheText: `Fiche complétée — ${text}` }
      : { fiche: 'none', ficheId: '', ficheText: '' }
  return { ...verdict, ...fiche }
})
vi.mock('../../../src/services/ai/llm-chat-service.js', () => ({ generateJson, generateChatCompletion: vi.fn() }))

describe("Esprit's genres and importance (integration, real Postgres)", () => {
  let app: FastifyInstance
  let service: typeof import('../../../src/services/note-genre-service.js')
  let userId: string
  let token: string

  const call = async (method: 'GET' | 'POST', url: string, payload?: unknown) => {
    const res = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { authorization: `Bearer ${token}` },
      ...(payload !== undefined && { payload: payload as object }),
    })
    return { status: res.statusCode, body: res.json() }
  }
  const note = (content: string) => app.prisma.note.create({ data: { userId, content } })
  const reload = (id: string) => app.prisma.note.findUniqueOrThrow({ where: { id } })

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    service = await import('../../../src/services/note-genre-service.js')
    app = buildApp()
    await app.ready()
    userId = (await app.prisma.user.create({ data: { email: `test-genres-${randomUUID()}@example.com`, passwordHash: 'x' } })).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
  })

  afterAll(async () => {
    await app.prisma.note.deleteMany({ where: scopedTo(userId) })
    await app.prisma.noteGenre.deleteMany({ where: scopedTo(userId) })
    await app.prisma.user.deleteMany({ where: { id: userId } })
    await app.close()
  })

  it('proposes a first set of genres from the notes, filed nowhere until Mel accepts', async () => {
    await note('Journée difficile, je doute de mon projet [sure:Vie perso]')
    const prisma = app.prisma as never
    expect(await service.runClassification(prisma, userId)).toBe('2 genre(s) proposed')
    // Nothing active yet: no note is filed.
    expect(await service.runClassification(prisma, userId)).toBe('0 note(s) classified')
    const genres = (await call('GET', '/notes/genres')).body.data
    expect(genres.map((genre: { name: string; status: string }) => [genre.name, genre.status])).toEqual([
      ['Vie perso', 'proposed'],
      ['Idées de dev', 'proposed'],
    ])
    expect(new Set(genres.map((genre: { color: string }) => genre.color)).size).toBe(2)
    for (const genre of genres) expect((await call('POST', `/notes/genres/${genre.id}/accept`)).status).toBe(200)
  })

  it('files a clear note, proposes when unsure or when nothing fits, leaves a note for the app genreless', async () => {
    const unsure = await note('Une app pour suivre mes humeurs ? [unsure:Idées de dev|Vie perso]')
    const fresh = await note('Recette de crêpes de ma grand-mère [new:Cuisine]')
    const forApp = await note('Rappelle-moi d’appeler Paul demain')
    expect(await service.runClassification(app.prisma as never, userId)).toBe('4 note(s) classified')

    const genres = await app.prisma.noteGenre.findMany({ where: { userId } })
    const byName = (name: string) => genres.find((genre) => genre.name === name)!
    const sure = await app.prisma.note.findFirstOrThrow({ where: { userId, content: { contains: 'difficile' } } })
    expect(sure).toMatchObject({ genreId: byName('Vie perso').id, importance: 'normal', genreProposal: null })
    expect(await reload(unsure.id)).toMatchObject({
      genreId: null,
      genreProposal: { options: [byName('Idées de dev').id, byName('Vie perso').id] },
    })
    // A new genre only proposed, waiting for Mel.
    expect(byName('Cuisine').status).toBe('proposed')
    expect(await reload(fresh.id)).toMatchObject({ genreId: null, genreProposal: { options: [byName('Cuisine').id] } })
    expect(await reload(forApp.id)).toMatchObject({ genreId: null, importance: 'app', genreProposal: null })
  })

  it("applies Mel's choice through sync: a picked proposed genre turns active; a star alone never re-sorts", async () => {
    const fresh = await app.prisma.note.findFirstOrThrow({ where: { userId, content: { contains: 'crêpes' } } })
    const cuisine = await app.prisma.noteGenre.findFirstOrThrow({ where: { userId, name: 'Cuisine' } })
    const { sortQueue } = await import('../../../src/workers/queue-registry.js')
    const sortAdd = vi.spyOn(sortQueue, 'add')
    const op = (choice: unknown) => ({
      idempotencyKey: randomUUID(),
      operationType: 'update',
      entityType: 'note',
      entityId: fresh.id,
      payload: { content: fresh.content, choice },
      clientTimestamp: new Date().toISOString(),
    })
    expect((await call('POST', '/sync', { operations: [op({ genreId: cuisine.id, importance: 'high' })] })).body.data.results[0].success).toBe(true)
    expect(await reload(fresh.id)).toMatchObject({ genreId: cuisine.id, importance: 'high', genreProposal: null })
    expect((await app.prisma.noteGenre.findUniqueOrThrow({ where: { id: cuisine.id } })).status).toBe('active')
    expect(sortAdd).not.toHaveBeenCalled()

    // A genre Mel names is created active.
    await call('POST', '/sync', { operations: [op({ newGenreName: 'Famille' })] })
    const famille = await app.prisma.noteGenre.findFirstOrThrow({ where: { userId, name: 'Famille' } })
    expect(famille.status).toBe('active')
    expect((await reload(fresh.id)).genreId).toBe(famille.id)
    sortAdd.mockRestore()
  })

  it('sends the genres and each note’s place to the phone', async () => {
    const { data } = (await call('GET', '/sync/snapshot?tables=note,note_genre')).body
    expect(data.note_genre.map((genre: { name: string }) => genre.name).sort()).toEqual(
      ['Cuisine', 'Famille', 'Idées de dev', 'Vie perso'].sort(),
    )
    const unsure = data.note.find((row: { content: string }) => row.content.includes('humeurs'))
    expect(unsure).toMatchObject({ genreId: null, importance: 'normal', genreProposal: { options: expect.any(Array) } })
    expect(typeof data.note.find((row: { content: string }) => row.content.includes('difficile')).classifiedAt).toBe('string')
  })

  it('merges a genre into another, and a removed genre sends its notes back to be filed', async () => {
    const genres = await app.prisma.noteGenre.findMany({ where: { userId } })
    const byName = (name: string) => genres.find((genre) => genre.name === name)!
    expect((await call('POST', `/notes/genres/${byName('Famille').id}/merge`, { intoId: byName('Vie perso').id })).status).toBe(200)
    const crepes = await app.prisma.note.findFirstOrThrow({ where: { userId, content: { contains: 'crêpes' } } })
    expect(crepes.genreId).toBe(byName('Vie perso').id)
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/notes/genres/${byName('Vie perso').id}`,
      headers: { authorization: `Bearer ${token}` },
    })
    expect(res.statusCode).toBe(200)
    expect(await reload(crepes.id)).toMatchObject({ genreId: null, classifiedAt: null })
  })

  it('never overrides an importance Mel chose; judges again the ones the AI set', async () => {
    const mine = await note('Ce soir je me sens fier [unsure:Idées de dev|Cuisine]')
    await service.applyChoice(app.prisma as never, userId, mine.id, { importance: 'high' })
    expect(await reload(mine.id)).toMatchObject({ importance: 'high', importanceBy: 'mel' })
    await service.classifyNotes(app.prisma as never, userId)
    expect(await reload(mine.id)).toMatchObject({ importance: 'high', importanceBy: 'mel' })

    generateJson.mockImplementationOnce(async (prompt: string) => ({
      notes: [...prompt.matchAll(/^--- ([0-9a-f-]{36}) ---$/gm)].map((match) => ({ id: match[1]!, importance: 'app' })),
    }))
    await service.reviewImportance(app.prisma as never, userId)
    expect((await reload(mine.id)).importance).toBe('high')
    const byAi = await app.prisma.note.findFirstOrThrow({ where: { userId, content: { contains: 'humeurs' } } })
    expect(byAi).toMatchObject({ importance: 'app', importanceBy: 'ai' })
  })

  // Mel, 2026-10-12 — away from the PC, the phone edits the genres and
  // files the notes itself (Gemini); the PC takes both as sent.
  const sync = (operations: object[]) => call('POST', '/sync', { operations })
  const op = (entityType: string, entityId: string, payload: object, operationType = 'create') => ({
    idempotencyKey: randomUUID(),
    operationType,
    entityType,
    entityId,
    payload,
    clientTimestamp: new Date().toISOString(),
  })

  it('takes the genres written on the phone: created, a name taken gets « (2) », deleted sends its notes back', async () => {
    const id = randomUUID()
    let res = await sync([
      op('note_genre', id, { name: 'Voyages', color: 'sky', description: 'Les trajets.', status: 'active' }),
    ])
    expect(res.body.data.results[0]).toMatchObject({ success: true })
    expect(await app.prisma.noteGenre.findUnique({ where: { id } })).toMatchObject({ name: 'Voyages', status: 'active' })
    const twin = randomUUID()
    await sync([op('note_genre', twin, { name: 'voyages', color: 'nope', status: 'proposed' })])
    expect(await app.prisma.noteGenre.findUnique({ where: { id: twin } })).toMatchObject({
      name: 'voyages (2)',
      color: 'slate',
    })
    const filed = await app.prisma.note.create({
      data: { userId, content: 'Train pour Madrid', genreId: id, classifiedAt: new Date() },
    })
    res = await sync([op('note_genre', id, {}, 'delete'), op('note_genre', twin, {}, 'delete')])
    expect(res.body.data.results.every((r: { success: boolean }) => r.success)).toBe(true)
    expect(await app.prisma.noteGenre.findUnique({ where: { id } })).toBeNull()
    expect(await reload(filed.id)).toMatchObject({ genreId: null, classifiedAt: null })
  })

  it('takes a note filed on the phone as is — unless the PC filed it first; never another user’s genre', async () => {
    const genre = randomUUID()
    const fresh = randomUUID()
    const noteId = randomUUID()
    const content = 'Le livre sur les habitudes, très bon [sure:Lectures]'
    const res = await sync([
      op('note_genre', genre, { name: 'Lectures', color: 'teal', status: 'active' }),
      op('note_genre', fresh, { name: 'Cuisine du monde', color: 'rose', status: 'proposed' }),
      op('note', noteId, {
        content,
        classifiedHere: { importance: 'high', genreId: null, options: [fresh, genre, randomUUID()] },
      }),
    ])
    expect(res.body.data.results.every((r: { success: boolean }) => r.success)).toBe(true)
    const filed = await reload(noteId)
    expect(filed).toMatchObject({
      importance: 'high',
      importanceBy: 'ai',
      genreId: null,
      genreProposal: { options: [fresh, genre] },
    })
    expect(filed.classifiedAt).not.toBeNull()
    generateJson.mockClear()
    // The PC finds it filed: no AI asked for it.
    await service.classifyNotes(app.prisma as never, userId)
    expect(generateJson.mock.calls.some(([prompt]) => String(prompt).includes(noteId))).toBe(false)
    // Sent again later: the place the PC holds stays.
    await sync([op('note', noteId, { content, classifiedHere: { importance: 'app', genreId: genre, options: [] } })])
    expect(await reload(noteId)).toMatchObject({ importance: 'high', genreId: null })
  })

  // Mel, 2026-10-17 — « l'IA la lit et fait une note raccourcie et explicite ;
  // si elle est en lien avec une note existante, l'IA la modifie ».
  it('shows hidden fiches and files old hidden notes again, never what Mel marked or a fiche sums up', async () => {
    const now = new Date()
    const hidden = await app.prisma.note.create({
      data: { userId, content: 'Comparatif de téléphones', importance: 'app', importanceBy: 'ai', classifiedAt: now },
    })
    const mine = await app.prisma.note.create({
      data: { userId, content: 'Réponse à l’examen', importance: 'app', importanceBy: 'mel', classifiedAt: now },
    })
    const summed = await app.prisma.note.create({
      data: { userId, content: 'Résumée', importance: 'app', importanceBy: 'ai', classifiedAt: now },
    })
    const fiche = await app.prisma.note.create({
      data: { userId, content: 'La fiche', importance: 'app', importanceBy: 'ai', classifiedAt: now, sourceIds: [summed.id] },
    })
    await service.rereadOldNotes(app.prisma as never, userId)
    expect((await reload(fiche.id)).importance).toBe('normal')
    expect((await reload(hidden.id)).classifiedAt).toBeNull()
    expect((await reload(mine.id)).classifiedAt).not.toBeNull()
    expect((await reload(summed.id)).classifiedAt).not.toBeNull()
  })

  it('sums a note up in a fiche, completes it with the next one, and keeps Mel’s notes « Pour NEXUS »', async () => {
    const first = await note('Idée de potager sur le balcon [sure:Idées de dev] [fiche]')
    const second = await note('Le potager : tomates cerises plein sud [sure:Idées de dev] [merge]')
    await service.classifyNotes(app.prisma as never, userId)
    const fiche = await app.prisma.note.findFirstOrThrow({ where: { userId, sourceIds: { has: first.id } } })
    expect(fiche.sourceIds).toEqual([first.id, second.id])
    expect(fiche.content).toBe('Fiche complétée — Le potager : tomates cerises plein sud [sure:Idées de dev] [merge]')
    // Filed by the first note (the AI gives no star, Mel 2026-11-02), never sorted (no task made twice).
    expect(fiche.importance).toBe('normal')
    expect(fiche.sortedAt).not.toBeNull()
    expect(fiche.classifiedAt).not.toBeNull()
    expect(await reload(first.id)).toMatchObject({ importance: 'app', content: first.content })
    expect(await reload(second.id)).toMatchObject({ importance: 'app' })
    // Never summed up again, and never judged back out of « Pour NEXUS ».
    generateJson.mockClear()
    await service.classifyNotes(app.prisma as never, userId)
    expect(generateJson).not.toHaveBeenCalled()
    generateJson.mockImplementationOnce(async (prompt: string) => ({
      notes: [...prompt.matchAll(/^--- ([0-9a-f-]{36}) ---$/gm)].map((match) => ({ id: match[1]!, importance: 'normal' })),
    }))
    await service.reviewImportance(app.prisma as never, userId)
    expect((await reload(first.id)).importance).toBe('app')

    // The phone gets the fiche with its notes.
    const { data } = (await call('GET', '/sync/snapshot?tables=note')).body
    expect(data.note.find((row: { id: string }) => row.id === fiche.id).sourceIds).toEqual([first.id, second.id])

    // A fiche the phone wrote (Gemini, the PC away): kept with its notes, never sorted or summed up again.
    const phoneFiche = randomUUID()
    const res = await sync([
      op('note', phoneFiche, {
        content: 'Fiche écrite sur le téléphone',
        sortedAt: new Date().toISOString(),
        sourceIds: [first.id],
        classifiedHere: { importance: 'normal', genreId: null, options: [] },
      }),
    ])
    expect(res.body.data.results[0]).toMatchObject({ success: true })
    const kept = await reload(phoneFiche)
    expect(kept.sourceIds).toEqual([first.id])
    expect(kept.sortedAt).not.toBeNull()
    // Completed on the phone later: its notes follow.
    await sync([
      op('note', phoneFiche, { content: 'Fiche complétée sur le téléphone', sourceIds: [first.id, second.id] }, 'update'),
    ])
    expect((await reload(phoneFiche)).sourceIds).toEqual([first.id, second.id])
    await app.prisma.syncOperation.deleteMany({ where: scopedTo(userId) })
  })
})
