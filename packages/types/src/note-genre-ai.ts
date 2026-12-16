import { GENRE_COLORS, type GenreColor, type NoteImportance } from './entities'
import { personalize, promptName } from './prompt-name'

// Mel, 2026-10-12 — « hors-ligne du serveur, Gemini peut tout faire »:
// Esprit's genres — the first set proposed from the notes, then each note
// filed by genre and importance — asked the same way by the PC (apps/api
// note-genre-service.ts, Claude first) and the phone (apps/mobile src/ai/
// classify-here.ts, Gemini when the PC is away). Pure: no zod.

export const GENRE_SAMPLE_NOTES = 120
export const GENRE_SAMPLE_CHARS = 280
export const GENRE_BATCH = 10
export const GENRE_NOTE_CHARS = 1_500

// Mel, 2026-10-05 (after the first run): ★ is for what is worth reading
// again — never a plain account of the day; plans and logistics (an outing,
// an appointment) are for the app, useless once past.
export const IMPORTANCE_RULES = `importance — "high" only for what keeps its value when read again months later: a realisation or insight, a decision and its reasons, an idea worth developing, something felt strongly and worked through. A plain account of what Mel did that day is "normal", not "high". "app" for what was only written to feed the app or is useless once past: a task or reminder, a plan or logistics (going somewhere, an appointment, an outing, an event to attend), a quick fact about someone, a meal, a test of the app — and anything about the NEXUS app itself, written for its making (Mel, 2026-10-10): an improvement to do, a bug, a feature idea, how a screen should behave, information meant for the app. A list Mel keeps adding to (shopping, things to buy, pack or see) is "normal" (Mel, 2026-10-21). Else "normal".`

// Mel, 2026-10-21 — « Halloween, je veux le voir, car à venir »: an event
// still ahead is read again (normal), a past one is only the app's.
export function upcomingRule(today: string): string {
  return `Today is ${today}. An event, outing, party, trip or show still to come (its date is today or later) is "normal", even though it is a plan; once its date has passed it is "app". What serves an event still to come (its menu, its guests, its group, what to bring) is "normal" too, until the event has passed. A task or reminder stays "app". A relative date ("ce soir", "demain", "vendredi") counts from the day the note was written.`
}

// Mel, 2026-10-21 — « mes papiers réunis dans une fiche »: the one fiche
// holding Mel's numbers, and the shopping list — always offered to be
// completed, however old (a second one is never wanted).
export const PAPERS_TITLE = 'Mes papiers'
export const SHOPPING_TITLE = 'Liste de courses'
const PINNED_FICHE = /^\s*(mes papiers|liste de courses)\b/i
export function isPinnedFiche(content: string): boolean {
  return PINNED_FICHE.test(content)
}

export const GENRE_SYSTEM =
  'You organise the personal notes of Mel in NEXUS, a second-brain app. You write genre names and descriptions in French.'

export function genreSystem(name: string | null): string {
  return personalize(GENRE_SYSTEM, name, 'en')
}

export const INITIAL_GENRES_SCHEMA = {
  type: 'OBJECT',
  properties: {
    genres: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { name: { type: 'STRING' }, description: { type: 'STRING' } },
        required: ['name', 'description'],
      },
    },
  },
  required: ['genres'],
}

export function initialGenresPrompt(contents: string[], name: string | null): string {
  const who = promptName(name, 'en')
  return `Here are ${who}'s notes (most recent first, shortened):
${contents.map((content) => `- ${content.replace(/\s+/g, ' ').slice(0, GENRE_SAMPLE_CHARS)}`).join('\n')}

Propose 4 to 8 broad genres to sort them in, covering most notes, never overlapping: e.g. personal life and feelings, development ideas, learning, health, school/work. name: short, in French (1–3 words, capitalised); description: one French sentence saying what goes there. Notes written only to feed the app (tasks, reminders) need no genre of their own.`
}

// ── Checks: the whole answer refused when malformed (the caller retries) ──

export class GenreAnswerError extends Error {
  constructor() {
    super('Malformed genre answer')
    this.name = 'GenreAnswerError'
  }
}

function fail(): never {
  throw new GenreAnswerError()
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export function parseInitialGenres(raw: unknown): Array<{ name: string; description: string }> {
  if (!isRecord(raw) || !Array.isArray(raw.genres) || raw.genres.length === 0) fail()
  return raw.genres.map((genre) => {
    if (!isRecord(genre) || typeof genre.name !== 'string' || typeof genre.description !== 'string') fail()
    const name = genre.name.trim()
    if (!name) fail()
    return { name, description: genre.description }
  })
}

export interface GenreVerdict {
  id: string
  importance: Exclude<NoteImportance, null>
  genreId: string
  sure: boolean
  alternatives: string[]
  newGenreName: string
  newGenreDescription: string
}

export function parseClassifyReply(raw: unknown): GenreVerdict[] {
  if (!isRecord(raw) || !Array.isArray(raw.notes)) fail()
  return raw.notes.map((note) => {
    if (!isRecord(note)) fail()
    const { id, importance, genreId, sure, alternatives, newGenreName, newGenreDescription } = note
    if (
      typeof id !== 'string' ||
      (importance !== 'high' && importance !== 'normal' && importance !== 'app') ||
      typeof genreId !== 'string' ||
      typeof sure !== 'boolean' ||
      !Array.isArray(alternatives) ||
      !alternatives.every((item) => typeof item === 'string') ||
      typeof newGenreName !== 'string' ||
      typeof newGenreDescription !== 'string'
    ) {
      fail()
    }
    return {
      id,
      // Mel, 2026-11-02: the stars are Mel's alone; the AI never gives one.
      importance: importance === 'high' ? 'normal' : importance,
      genreId,
      sure,
      alternatives: alternatives as string[],
      newGenreName,
      newGenreDescription,
    }
  })
}

// Where a note goes from its verdict: a genre (sure, or nowhere else to go;
// none for a note for the app), or options for Mel to pick — a new genre to
// propose first when nothing fits. Mel, 2026-10-21: then the closest
// existing genre is offered too (a new genre is Mel's to create).
export function placeNote(
  verdict: GenreVerdict,
  activeIds: ReadonlySet<string>,
): { genreId: string | null; options: string[]; newGenre: { name: string; description: string } | null } {
  const chosen = activeIds.has(verdict.genreId) ? verdict.genreId : null
  const others = verdict.alternatives.filter((id) => activeIds.has(id) && id !== chosen)
  if (verdict.newGenreName.trim()) {
    // Nothing fits: a new genre, proposed (with the closest ones).
    return {
      genreId: null,
      options: chosen ? [chosen, ...others] : others,
      newGenre: { name: verdict.newGenreName, description: verdict.newGenreDescription },
    }
  }
  if (chosen && !verdict.sure && others.length > 0) {
    // Hesitating between genres: Mel picks.
    return { genreId: null, options: [chosen, ...others], newGenre: null }
  }
  // Sure, or nowhere else to go; or no genre at all (a note for the app).
  return { genreId: chosen, options: [], newGenre: null }
}

// The first colour not taken yet (they cycle once all are used).
export function nextGenreColor(used: readonly string[]): GenreColor {
  return GENRE_COLORS.find((color) => !used.includes(color)) ?? GENRE_COLORS[used.length % GENRE_COLORS.length]!
}

// A genre's name as kept (and compared without case).
export const genreName = (name: string): string => name.trim().slice(0, 40)

// ── Fiches (Mel, 2026-10-17) ──
// « Lorsque je rentre une note, quelle qu'elle soit, elle est directement mise
// pour l'app ; j'ai accès aux notes seulement si je vais les chercher ; l'IA
// la lit et fait une note raccourcie et explicite. Si la nouvelle note est en
// lien ou peut être ajoutée à une note déjà existante, l'IA la modifie et
// ajoute l'info. » Each new note, one at a time, is filed as before and
// summed up: a new fiche, or an existing one rewritten with it ("merge") —
// or none for what is only for the app (a task, a reminder, logistics). Mel's
// note then goes « Pour NEXUS », kept and searchable; the fiche is what the
// list shows.

export const FICHE_CANDIDATES = 40
export const FICHE_CHARS = 1_500
export const FICHE_NOTE_CHARS = 6_000

export const FILE_NOTE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    importance: { type: 'STRING', enum: ['high', 'normal', 'app'] },
    genreId: { type: 'STRING' },
    sure: { type: 'BOOLEAN' },
    alternatives: { type: 'ARRAY', items: { type: 'STRING' } },
    newGenreName: { type: 'STRING' },
    newGenreDescription: { type: 'STRING' },
    fiche: { type: 'STRING', enum: ['new', 'merge', 'none'] },
    ficheId: { type: 'STRING' },
    ficheText: { type: 'STRING' },
  },
  required: [
    'importance',
    'genreId',
    'sure',
    'alternatives',
    'newGenreName',
    'newGenreDescription',
    'fiche',
    'ficheId',
    'ficheText',
  ],
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

// "2026-10-16" → "Friday 2026-10-16": « vendredi » is only resolved knowing the weekday.
export function withWeekday(day: string): string {
  const weekday = WEEKDAYS[new Date(`${day}T12:00:00Z`).getUTCDay()]
  return weekday ? `${weekday} ${day}` : day
}

export function fileNotePrompt(
  active: ReadonlyArray<{ id: string; name: string; description: string }>,
  fiches: ReadonlyArray<{ id: string; content: string; genre: string | null }>,
  // writtenOn: the day the note was written (its « demain » counts from it).
  note: { id: string; content: string; writtenOn?: string },
  name: string | null,
  today: string,
): string {
  const who = promptName(name, 'en')
  const known = fiches.map(
    (fiche) => `--- ${fiche.id}${fiche.genre ? ` (${fiche.genre})` : ''} ---\n${fiche.content.slice(0, FICHE_CHARS)}`,
  )
  return `Genres (use their id):
${active.map((genre) => `- ${genre.id}: ${genre.name} — ${genre.description}`).join('\n')}

${who}'s fiches so far (short notes the app wrote from ${who}'s notes; most recently changed first):
${known.length ? known.join('\n') : '(none yet)'}

New note written by ${who}${note.writtenOn ? ` on ${withWeekday(note.writtenOn)}` : ''}:
--- ${note.id} ---
${note.content.slice(0, FICHE_NOTE_CHARS)}

1. ${personalize(IMPORTANCE_RULES, name, 'en')} ${upcomingRule(today)}
2. genreId — ALWAYS one of the genres above: the closest one (Mel keeps few genres and only creates one when asked, Mel 2026-10-21); sure — true unless two of them fit equally well; alternatives — at most 2 other genre ids it could go to (when not sure). Only when the note fits none of them at all (rare): genreId the closest one all the same, sure false, and newGenreName (short, French, 1–3 words) with newGenreDescription (one French sentence) — Mel will be asked whether to create it; else both "". A note of importance "app" may have no genre (genreId "").
3. ${who} no longer reads the notes as written: they are kept aside, and ${who} reads fiches — a short, explicit version of them.
- fiche "none" only for a note with nothing to look up again: a single task or reminder (the app makes it a task), an appointment, a test of the app, an answer to one of the app's questions; ficheId and ficheText "". A list, a plan, information or an idea gets its fiche, whatever its importance.
- fiche "merge" when the note is about the same precise subject as one of the fiches above (it continues it, adds a fact or an idea, updates it), even when the note does not say so — a note listing more things to buy continues the shopping list fiche: ficheId — that fiche's id; ficheText — the WHOLE fiche rewritten with the new information added where it belongs: nothing it said is lost, unless the new note corrects or replaces it (then the new version); a list keeps every item, the new ones added, each only once.
- else fiche "new": ficheId ""; ficheText — the fiche of this note.
- ${who}'s papers: an identity or reference number (ID card, passport, NIE, social security, bank account, IBAN or RIB, insurance, tax, driving licence…) always goes into ONE fiche whose first line is "${PAPERS_TITLE}": "merge" into it when it is above, else "new" starting with that line; one line per paper ("- NIE : Z…, délivré le …"); importance "high".
- A list of things to buy, do or pack: each item on its own line "- [ ] item"; a shopping list's first line is "${SHOPPING_TITLE}". Merging, an item already ticked ("- [x] …") stays as it is.
A fiche is written in the language it is already written in — a new fiche in the language of the note being filed — as ${who} would write it to themselves (first person): a first line of a few words naming the subject (no "#", no "Titre :"), then the essentials in short sentences or lines starting with "- ". Every fact, name, date, number, idea, decision and feeling that matters is kept; a relative date ("ce soir", "demain", "vendredi") is written as the real date, counted from the day the note was written ("vendredi 16 octobre"); nothing is invented; filler, hesitations and repetitions go; what is vague is made explicit from the note itself (who, what, when). Much shorter than a long note; a short note stays short. No masculine or feminine agreement referring to ${who} (rephrase).`
}

export interface FileNoteVerdict extends GenreVerdict {
  fiche: 'new' | 'merge' | 'none'
  ficheId: string
  ficheText: string
}

export function parseFileNoteReply(raw: unknown, noteId: string): FileNoteVerdict {
  if (!isRecord(raw)) fail()
  const [verdict] = parseClassifyReply({ notes: [{ ...raw, id: noteId }] })
  const { fiche, ficheId, ficheText } = raw
  if (
    (fiche !== 'new' && fiche !== 'merge' && fiche !== 'none') ||
    typeof ficheId !== 'string' ||
    typeof ficheText !== 'string'
  ) {
    fail()
  }
  // A fiche without text is no fiche.
  const text = ficheText.trim()
  return { ...verdict!, fiche: text || fiche === 'none' ? fiche : 'none', ficheId, ficheText: text }
}

// What happens to a new note once read: the fiche to write (a new one, or the
// existing one `targetId` rewritten), or none — the note stays as it is.
export function ficheAction(
  verdict: FileNoteVerdict,
  fiches: ReadonlyArray<{ id: string }>,
  // The importance Mel gave the note (a star, « Pour NEXUS »…), if any.
  melImportance: NoteImportance | null,
):
  | { kind: 'none' }
  | { kind: 'new'; text: string; importance: NoteImportance }
  | { kind: 'merge'; targetId: string; text: string; importance: NoteImportance } {
  // Mel, 2026-10-21: only a note Mel put « Pour NEXUS » (an answer to the
  // app) goes without a fiche — a star or « Normale » no longer stops one.
  if (melImportance === 'app' || verdict.fiche === 'none') return { kind: 'none' }
  // Mel, 2026-11-02: a fiche is made to be read — 8 of 12 were hidden « Pour NEXUS ».
  const importance = melImportance ?? (verdict.importance === 'app' ? 'normal' : verdict.importance)
  if (verdict.fiche === 'merge' && fiches.some((fiche) => fiche.id === verdict.ficheId)) {
    return { kind: 'merge', targetId: verdict.ficheId, text: verdict.ficheText, importance }
  }
  return { kind: 'new', text: verdict.ficheText, importance }
}

const IMPORTANCE_RANK: Record<NoteImportance, number> = { app: 0, normal: 1, high: 2 }

// The stronger of two importances (a fiche completed by an important note);
// two notes « Pour NEXUS » make a fiche « Pour NEXUS ».
export function strongerImportance(a: string | null | undefined, b: string | null | undefined): NoteImportance {
  const known = [a, b].filter(
    (value): value is NoteImportance => value === 'app' || value === 'normal' || value === 'high',
  )
  if (known.length === 0) return 'normal'
  return known.reduce((best, value) => (IMPORTANCE_RANK[value] > IMPORTANCE_RANK[best] ? value : best))
}
