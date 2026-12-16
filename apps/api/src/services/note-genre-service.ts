import { Prisma as PrismaNS, type PrismaClient } from '@prisma/client'
import { z } from 'zod'
import {
  FICHE_CANDIDATES,
  FILE_NOTE_SCHEMA,
  GENRE_BATCH as BATCH,
  GENRE_COLORS,
  GENRE_NOTE_CHARS as NOTE_CHARS,
  GENRE_SAMPLE_NOTES as SAMPLE_NOTES,
  IMPORTANCE_RULES,
  INITIAL_GENRES_SCHEMA,
  PAPERS_TITLE,
  SHOPPING_TITLE,
  ficheAction,
  fileNotePrompt,
  genreName,
  genreSystem,
  initialGenresPrompt,
  isPinnedFiche,
  nextGenreColor,
  parseFileNoteReply,
  parseInitialGenres,
  personalize,
  placeNote,
  promptName,
  strongerImportance,
  upcomingRule,
  withWeekday,
  type GenreColor,
  type GenreProposal,
  type NoteChoice,
  type NoteGenre,
  type NoteImportance,
} from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import { firstUserId, livedParisDate } from '../lib/day-keys.js'
import { userAppLocale, userFirstName } from '../lib/user-name.js'
import { inAppLocale } from '@nexus/types'
import { RETRY_JOB_OPTIONS, embeddingQueue, graphQueue, maintenanceQueue } from '../workers/queue-registry.js'
import { generateJson } from './ai/llm-chat-service.js'
import { tagNote } from './ai/tagger-service.js'

// Mel, 2026-10-05 — Esprit sorts the notes by genre and importance. The AI
// (Claude, Gemini standing in) proposes a first set of genres from the notes
// themselves, which Mel accepts once; then it files each note: alone when
// sure, else it proposes two genres or a new one (created 'proposed', active
// only once Mel picks it). Importance: 'high' (to read again), 'normal', or
// 'app' (written to feed the app — a task, a reminder — hidden by default).

// Mel, 2026-10-12: the instructions, answer shapes and checks live in
// @nexus/types (note-genre-ai.ts), shared with the phone's own filing
// (Gemini when the PC is away).

type Prisma = Pick<PrismaClient, 'note' | 'noteGenre'>
type NoteUpdate = PrismaNS.NoteUpdateInput

export function toApiGenre(row: {
  id: string
  name: string
  color: string
  description: string
  status: string
  createdAt: Date
  updatedAt: Date
}): NoteGenre {
  return {
    id: row.id,
    name: row.name,
    color: (GENRE_COLORS as readonly string[]).includes(row.color) ? (row.color as GenreColor) : 'slate',
    description: row.description,
    status: row.status === 'proposed' ? 'proposed' : 'active',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

// A note's place in Esprit as the API and the phone read it.
export function noteGenreFields(row: {
  genreId: string | null
  importance: string | null
  classifiedAt: Date | null
  genreProposal: unknown
}): { genreId: string | null; importance: NoteImportance | null; classifiedAt: string | null; genreProposal: GenreProposal | null } {
  const options = (row.genreProposal as { options?: unknown } | null)?.options
  return {
    genreId: row.genreId,
    importance: row.importance === 'high' || row.importance === 'normal' || row.importance === 'app' ? row.importance : null,
    classifiedAt: row.classifiedAt?.toISOString() ?? null,
    genreProposal: Array.isArray(options) ? { options: options.filter((id): id is string => typeof id === 'string') } : null,
  }
}

// The first colour not taken yet (they cycle once all are used).
async function nextColor(prisma: Prisma, userId: string): Promise<GenreColor> {
  return nextGenreColor((await prisma.noteGenre.findMany({ where: { userId }, select: { color: true } })).map((row) => row.color))
}

// A genre by name, created when missing (names compared without case).
async function genreNamed(
  prisma: Prisma,
  userId: string,
  name: string,
  description: string,
  status: 'proposed' | 'active',
): Promise<string> {
  const clean = genreName(name)
  const existing = await prisma.noteGenre.findFirst({
    where: { userId, name: { equals: clean, mode: 'insensitive' } },
  })
  if (existing) {
    if (status === 'active' && existing.status !== 'active') {
      await prisma.noteGenre.update({ where: { id: existing.id }, data: { status: 'active' } })
    }
    return existing.id
  }
  const created = await prisma.noteGenre.create({
    data: { userId, name: clean, description: description.slice(0, 300), status, color: await nextColor(prisma, userId) },
  })
  return created.id
}

// No genre yet: a first set (4–8) drawn from a sample of the notes, all
// 'proposed' — Mel accepts, renames or drops them in Esprit. Returns how
// many were proposed (0 when there are genres already or no note).
export async function proposeInitialGenres(prisma: Prisma, userId: string): Promise<number> {
  if ((await prisma.noteGenre.count({ where: { userId } })) > 0) return 0
  const notes = await prisma.note.findMany({
    where: { userId, pendingTranscription: false },
    orderBy: { createdAt: 'desc' },
    take: SAMPLE_NOTES,
    select: { content: true },
  })
  if (notes.length === 0) return 0
  const name = await userFirstName(prisma, userId)
  const locale = await userAppLocale(prisma, userId)
  const genres = parseInitialGenres(
    await generateJson(
      inAppLocale(
        initialGenresPrompt(
          notes.map((note) => note.content),
          name,
        ),
        locale,
      ),
      inAppLocale(genreSystem(name), locale),
      INITIAL_GENRES_SCHEMA,
      { claude: 'sonnet' },
    ),
  )
  for (const genre of genres.slice(0, 8)) {
    await genreNamed(prisma, userId, genre.name, genre.description, 'proposed')
  }
  return Math.min(8, genres.length)
}

// The fiches Mel reads (Mel, 2026-10-17), the most recently changed first:
// what a new note may complete.
// Mel, 2026-10-21: « Mes papiers » and the shopping list are always among
// them, however old (a second one is never wanted).
async function recentFiches(prisma: Prisma, userId: string) {
  const select = { id: true, content: true, genreId: true, importance: true, importanceBy: true } as const
  const where = { userId, archivedAt: null, NOT: { sourceIds: { isEmpty: true } } }
  const recent = await prisma.note.findMany({ where, orderBy: { updatedAt: 'desc' }, take: FICHE_CANDIDATES, select })
  const pinned = (
    await prisma.note.findMany({
      where: { ...where, OR: [{ content: { startsWith: PAPERS_TITLE } }, { content: { startsWith: SHOPPING_TITLE } }] },
      select,
    })
  ).filter((fiche) => isPinnedFiche(fiche.content) && !recent.some((other) => other.id === fiche.id))
  return [...pinned, ...recent]
}

// A fiche written or rewritten: searchable and in the graph like any note.
async function indexNote(noteId: string): Promise<void> {
  await embeddingQueue
    .add('generate-embeddings', { entityType: 'note', entityId: noteId }, RETRY_JOB_OPTIONS)
    .catch(() => undefined)
  await graphQueue
    .add('sync-graph-node', { entityType: 'note', entityId: noteId, operation: 'upsert' }, RETRY_JOB_OPTIONS)
    .catch(() => undefined)
}

// The notes not classified yet, once Mel has at least one active genre —
// one at a time, the oldest first (Mel, 2026-10-17: a note may complete the
// fiche the one before it just wrote). Each is filed, then summed up in a
// fiche — a new one, or an existing one rewritten with it — and goes « Pour
// NEXUS » (its text never touched); a note only for the app stays as it is.
// Returns how many were classified.
export async function classifyNotes(prisma: Prisma, userId: string, limit = 30): Promise<number> {
  const name = await userFirstName(prisma, userId)
  const locale = await userAppLocale(prisma, userId)
  const genres = await prisma.noteGenre.findMany({ where: { userId } })
  const active = genres.filter((genre) => genre.status === 'active')
  if (active.length === 0) return 0
  const pending = await prisma.note.findMany({
    where: { userId, classifiedAt: null, pendingTranscription: false, sourceIds: { isEmpty: true } },
    orderBy: { createdAt: 'asc' },
    take: limit,
    select: { id: true, content: true, importance: true, importanceBy: true, createdAt: true },
  })
  const activeIds = new Set(active.map((genre) => genre.id))
  const genreNames = new Map(genres.map((genre) => [genre.id, genre.name]))
  let done = 0
  for (const note of pending) {
    const now = new Date()
    if (!note.content.trim()) {
      await prisma.note.update({ where: { id: note.id }, data: { classifiedAt: now } })
      continue
    }
    const fiches = await recentFiches(prisma, userId)
    const verdict = parseFileNoteReply(
      await generateJson(
        fileNotePrompt(
          active,
          fiches.map((fiche) => ({
            id: fiche.id,
            content: fiche.content,
            genre: (fiche.genreId && genreNames.get(fiche.genreId)) || null,
          })),
          { id: note.id, content: note.content, writtenOn: livedParisDate(note.createdAt) },
          name,
          livedParisDate(new Date()),
        ),
        inAppLocale(genreSystem(name), locale),
        FILE_NOTE_SCHEMA,
        { claude: 'sonnet' },
      ),
      note.id,
    )
    const placed = placeNote(verdict, activeIds)
    const options = placed.newGenre
      ? [
          await genreNamed(prisma, userId, placed.newGenre.name, placed.newGenre.description, 'proposed'),
          ...placed.options,
        ]
      : placed.options
    const proposal = options.length > 0 ? { options } : PrismaNS.DbNull
    const mel = note.importanceBy === 'mel'
    const action = ficheAction(verdict, fiches, mel ? (note.importance as NoteImportance) : null)
    if (action.kind === 'merge') {
      const target = fiches.find((fiche) => fiche.id === action.targetId)!
      await prisma.note.update({
        where: { id: target.id },
        data: {
          content: action.text,
          ...tagNote(action.text),
          sourceIds: { push: note.id },
          importance:
            target.importanceBy === 'mel'
              ? target.importance
              : strongerImportance(target.importance, action.importance),
        },
      })
      await indexNote(target.id)
    } else if (action.kind === 'new') {
      const fiche = await prisma.note.create({
        data: {
          userId,
          content: action.text,
          ...tagNote(action.text),
          sourceIds: [note.id],
          importance: action.importance,
          importanceBy: 'ai',
          genreId: placed.genreId,
          genreProposal: proposal,
          classifiedAt: now,
          // Never read by the sort: Mel's note is (no task made twice).
          sortedAt: now,
        },
      })
      await indexNote(fiche.id)
    }
    await prisma.note.update({
      where: { id: note.id },
      data:
        action.kind === 'none'
          ? {
              // Chosen by Mel: the AI never overrides it.
              importance: mel ? note.importance : verdict.importance,
              importanceBy: mel ? 'mel' : 'ai',
              genreId: placed.genreId,
              classifiedAt: now,
              genreProposal: proposal,
            }
          : // Summed up: kept « Pour NEXUS », the fiche carries the hesitation.
            {
              importance: 'app',
              importanceBy: 'ai',
              genreId: placed.genreId,
              classifiedAt: now,
              genreProposal: PrismaNS.DbNull,
            },
    })
    done += 1
  }
  return done
}

// Mel's decision on a note (sent with it through sync): its importance, a
// genre picked (activated when proposed), or a genre Mel names.
export async function applyChoice(prisma: Prisma, userId: string, noteId: string, choice: NoteChoice): Promise<void> {
  const data: NoteUpdate & { genreId?: string } = {}
  if (choice.importance) {
    data.importance = choice.importance
    data.importanceBy = 'mel'
  }
  if (choice.genreId) {
    const genre = await prisma.noteGenre.findFirst({ where: { id: choice.genreId, userId } })
    if (genre) {
      if (genre.status !== 'active') {
        await prisma.noteGenre.update({ where: { id: genre.id }, data: { status: 'active' } })
      }
      data.genreId = genre.id
    }
  } else if (choice.newGenreName?.trim()) {
    data.genreId = await genreNamed(prisma, userId, choice.newGenreName, '', 'active')
  }
  if (data.genreId) {
    data.genreProposal = PrismaNS.DbNull
    data.classifiedAt = new Date()
  } else if (choice.importance === 'app') {
    // Mel, 2026-10-21: « Pour NEXUS, ne pas ranger » — out of « à ranger »,
    // never filed by the AI.
    data.genreProposal = PrismaNS.DbNull
    data.classifiedAt = new Date()
  }
  if (choice.archived !== undefined) data.archivedAt = choice.archived ? new Date() : null
  if (Object.keys(data).length === 0) return
  const { genreId, ...rest } = data
  await prisma.note.update({
    where: { id: noteId },
    data: { ...rest, ...(genreId ? { genre: { connect: { id: genreId } } } : {}) },
  })
  await dropUnusedProposed(prisma, userId)
}

// A proposed genre nobody picked and no note still suggests goes away.
async function dropUnusedProposed(prisma: Prisma, userId: string): Promise<void> {
  const proposed = await prisma.noteGenre.findMany({ where: { userId, status: 'proposed' }, select: { id: true } })
  if (proposed.length === 0) return
  const stillSuggested = new Set<string>()
  const open = await prisma.note.findMany({
    where: { userId, genreProposal: { not: PrismaNS.DbNull } },
    select: { genreProposal: true },
  })
  for (const note of open) {
    for (const id of (note.genreProposal as { options?: string[] } | null)?.options ?? []) stillSuggested.add(id)
  }
  // The first set waits for Mel as a whole (no note points at it yet).
  const anyActive = (await prisma.noteGenre.count({ where: { userId, status: 'active' } })) > 0
  if (!anyActive) return
  const unused = proposed.filter((genre) => !stillSuggested.has(genre.id)).map((genre) => genre.id)
  if (unused.length) await prisma.noteGenre.deleteMany({ where: { id: { in: unused }, userId } })
}

// The maintenance job (every 30 min, and soon after a note is sorted or Mel
// changes the genres): the first set of genres proposed when there is none,
// else the notes not filed yet.
export async function runClassification(prisma: Prisma & Pick<PrismaClient, 'user'>, forUser?: string): Promise<string> {
  const userId = forUser ?? (await firstUserId(prisma as PrismaClient))
  if (!userId) return 'no_user'
  const proposed = await proposeInitialGenres(prisma, userId)
  if (proposed > 0) return `${proposed} genre(s) proposed`
  return `${await classifyNotes(prisma, userId)} note(s) classified`
}

// Once within half a minute however many ask (one job id per window).
export function classifySoon(): Promise<unknown> {
  return maintenanceQueue
    .add(
      'notes-classify',
      {},
      { jobId: `notes-classify-${Math.floor(Date.now() / 30_000)}`, delay: 5_000, removeOnComplete: true, removeOnFail: 20 },
    )
    .catch(() => undefined)
}

const REVIEW_SCHEMA = {
  type: 'OBJECT',
  properties: {
    notes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { id: { type: 'STRING' }, importance: { type: 'STRING', enum: ['high', 'normal', 'app'] } },
        required: ['id', 'importance'],
      },
    },
  },
  required: ['notes'],
}
const reviewSchema = z.object({
  notes: z.array(z.object({ id: z.string(), importance: z.enum(['high', 'normal', 'app']) })),
})

// Mel, 2026-10-21 — « Halloween, je veux le voir, car à venir »: every day,
// the fiches whose importance Mel didn't set are judged again with today's
// date — an event to come shows, a past one goes « Pour NEXUS », « Mes
// papiers » stays important. Returns how many changed.
export async function reviewFiches(prisma: Prisma, userId: string): Promise<number> {
  const name = await userFirstName(prisma, userId)
  const locale = await userAppLocale(prisma, userId)
  const fiches = await prisma.note.findMany({
    where: {
      userId,
      archivedAt: null,
      NOT: { sourceIds: { isEmpty: true } },
      OR: [{ importanceBy: null }, { importanceBy: 'ai' }],
    },
    orderBy: { updatedAt: 'desc' },
    select: { id: true, content: true, importance: true, sourceIds: true },
  })
  // The day each fiche's latest note was written: an old fiche saying « ce
  // soir » is then known to be past (Mel, 2026-10-22).
  const written = new Map(
    (
      await prisma.note.findMany({
        where: { userId, id: { in: fiches.flatMap((fiche) => fiche.sourceIds) } },
        select: { id: true, createdAt: true },
      })
    ).map((note) => [note.id, note.createdAt]),
  )
  const writtenOn = (sourceIds: string[]): string => {
    const days = sourceIds.flatMap((id) => {
      const at = written.get(id)
      return at ? [at.getTime()] : []
    })
    return days.length ? ` (from a note written on ${withWeekday(livedParisDate(new Date(Math.max(...days))))})` : ''
  }
  let changed = 0
  for (let start = 0; start < fiches.length; start += BATCH) {
    const batch = fiches.slice(start, start + BATCH)
    const reply = reviewSchema.parse(
      await generateJson(
        `Fiches (short notes the app wrote from ${promptName(name, 'en')}'s notes):
${batch.map((fiche) => `--- ${fiche.id} ---${writtenOn(fiche.sourceIds)}\n${fiche.content.slice(0, NOTE_CHARS)}`).join('\n')}

For each fiche, ${personalize(IMPORTANCE_RULES, name, 'en')} ${upcomingRule(livedParisDate(new Date()))} The fiche "${PAPERS_TITLE}" is "high".`,
        inAppLocale(genreSystem(name), locale),
        REVIEW_SCHEMA,
        { claude: 'sonnet' },
      ),
    )
    for (const fiche of batch) {
      const verdict = reply.notes.find((row) => row.id === fiche.id)
      if (!verdict || verdict.importance === fiche.importance) continue
      await prisma.note.update({ where: { id: fiche.id }, data: { importance: verdict.importance, importanceBy: 'ai' } })
      changed += 1
    }
  }
  return changed
}

// Every user's fiches (the maintenance job, each morning).
export async function runFicheReview(prisma: Prisma & Pick<PrismaClient, 'user'>): Promise<string> {
  const users = await prisma.user.findMany({ select: { id: true } })
  let changed = 0
  for (const user of users) changed += await reviewFiches(prisma, user.id)
  return `${changed} fiche(s) changed`
}

// Mel, 2026-10-05 — the importance judged again with the rules above, for the
// notes Mel never set it on (their genres untouched). Returns how many changed.
export async function reviewImportance(prisma: Prisma, userId: string): Promise<number> {
  const name = await userFirstName(prisma, userId)
  const locale = await userAppLocale(prisma, userId)
  // Mel's notes summed up in a fiche stay « Pour NEXUS » (2026-10-17).
  const summed = new Set(
    (
      await prisma.note.findMany({
        where: { userId, NOT: { sourceIds: { isEmpty: true } } },
        select: { sourceIds: true },
      })
    ).flatMap((fiche) => fiche.sourceIds),
  )
  const notes = (
    await prisma.note.findMany({
      where: { userId, pendingTranscription: false, OR: [{ importanceBy: null }, { importanceBy: 'ai' }] },
      orderBy: { createdAt: 'desc' },
      select: { id: true, content: true, importance: true },
    })
  ).filter((note) => !summed.has(note.id))
  let changed = 0
  for (let start = 0; start < notes.length; start += BATCH) {
    const batch = notes.slice(start, start + BATCH)
    const reply = reviewSchema.parse(
      await generateJson(
        `Notes:
${batch.map((note) => `--- ${note.id} ---\n${note.content.slice(0, NOTE_CHARS)}`).join('\n')}

For each note, ${personalize(IMPORTANCE_RULES, name, 'en')}`,
        inAppLocale(genreSystem(name), locale),
        REVIEW_SCHEMA,
        { claude: 'sonnet' },
      ),
    )
    for (const note of batch) {
      const verdict = reply.notes.find((row) => row.id === note.id)
      if (!verdict) continue
      await prisma.note.update({ where: { id: note.id }, data: { importance: verdict.importance, importanceBy: 'ai' } })
      if (verdict.importance !== note.importance) changed += 1
    }
  }
  return changed
}

// --- Mel's edits (online, from Esprit) -------------------------------------

async function ownGenre(prisma: Prisma, userId: string, id: string) {
  const genre = await prisma.noteGenre.findFirst({ where: { id, userId } })
  if (!genre) throw new NexusError('GENRE_NOT_FOUND', 404, 'Genre not found')
  return genre
}

export async function listGenres(prisma: Prisma, userId: string): Promise<NoteGenre[]> {
  return (await prisma.noteGenre.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } })).map(toApiGenre)
}

// Accepts a proposed genre (the first set, one at a time).
export async function acceptGenre(prisma: Prisma, userId: string, id: string): Promise<NoteGenre> {
  await ownGenre(prisma, userId, id)
  return toApiGenre(await prisma.noteGenre.update({ where: { id }, data: { status: 'active' } }))
}

export async function updateGenre(
  prisma: Prisma,
  userId: string,
  id: string,
  patch: { name?: string; color?: GenreColor; description?: string },
): Promise<NoteGenre> {
  await ownGenre(prisma, userId, id)
  if (patch.name) {
    const clash = await prisma.noteGenre.findFirst({
      where: { userId, id: { not: id }, name: { equals: patch.name.trim(), mode: 'insensitive' } },
    })
    if (clash) throw new NexusError('GENRE_EXISTS', 409, 'A genre already has this name')
  }
  return toApiGenre(
    await prisma.noteGenre.update({
      where: { id },
      data: {
        ...(patch.name ? { name: patch.name.trim().slice(0, 40) } : {}),
        ...(patch.color ? { color: patch.color } : {}),
        ...(patch.description !== undefined ? { description: patch.description.slice(0, 300) } : {}),
      },
    }),
  )
}

// Its notes move into `intoId`, then it goes.
// Mel, 2026-11-02 — the old notes read again: fiches the AI hid « Pour NEXUS »
// come back into view (« Build pour Alex »), and hidden notes without a fiche
// are filed again — except what Mel marked and what a fiche already sums up.
// Never sorted again (no task made twice). Returns how many.
export async function rereadOldNotes(prisma: Prisma, userId: string): Promise<number> {
  const notes = await prisma.note.findMany({
    where: { userId, archivedAt: null },
    select: { id: true, importance: true, importanceBy: true, genreId: true, sourceIds: true },
  })
  const summed = new Set(notes.flatMap((note) => note.sourceIds))
  const byAi = notes.filter((note) => note.importanceBy !== 'mel')
  const fiches = byAi.filter((note) => note.sourceIds.length > 0 && note.importance === 'app').map((note) => note.id)
  const unfiled = byAi
    .filter(
      (note) =>
        note.sourceIds.length === 0 && !summed.has(note.id) && (note.importance === 'app' || note.genreId === null),
    )
    .map((note) => note.id)
  await prisma.note.updateMany({ where: { userId, id: { in: fiches } }, data: { importance: 'normal' } })
  await prisma.note.updateMany({ where: { userId, id: { in: unfiled } }, data: { classifiedAt: null } })
  return fiches.length + unfiled.length
}

export async function mergeGenre(prisma: Prisma, userId: string, id: string, intoId: string): Promise<void> {
  if (id === intoId) return
  await ownGenre(prisma, userId, id)
  await ownGenre(prisma, userId, intoId)
  await prisma.note.updateMany({ where: { userId, genreId: id }, data: { genreId: intoId } })
  await prisma.noteGenre.update({ where: { id: intoId }, data: { status: 'active' } })
  await prisma.noteGenre.delete({ where: { id } })
}

// Removes a genre; its notes go back to the AI to be filed again.
export async function deleteGenre(prisma: Prisma, userId: string, id: string): Promise<void> {
  await ownGenre(prisma, userId, id)
  await prisma.note.updateMany({ where: { userId, genreId: id }, data: { genreId: null, classifiedAt: null } })
  await prisma.noteGenre.delete({ where: { id } })
}
