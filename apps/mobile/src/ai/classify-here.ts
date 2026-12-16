import { Q } from '@nozbe/watermelondb';
import {
  FICHE_CANDIDATES,
  FILE_NOTE_SCHEMA,
  GENRE_SAMPLE_NOTES,
  INITIAL_GENRES_SCHEMA,
  ficheAction,
  fileNotePrompt,
  genreName,
  genreSystem,
  initialGenresPrompt,
  isPinnedFiche,
  nextGenreColor,
  parseFileNoteReply,
  parseInitialGenres,
  placeNote,
  strongerImportance,
  type NoteImportance,
} from '@nexus/types';
import { database } from '../offline/database';
import { newId } from '../offline/id';
import { aiRoute } from './ai-route';
import { geminiJson } from './gemini-direct';
import { everyFrenchInAppLanguage } from '../i18n/ai-language';
import { myFirstName } from '../lib/user-name';
import { livedDayKey } from '../lib/format';
import type { NoteModel } from '../offline/models/NoteModel';
import type { NoteGenreModel } from '../offline/models/NoteGenreModel';

// Mel, 2026-10-12 — « hors-ligne du serveur, Gemini peut tout faire »:
// Esprit's genres filed here by Gemini when the PC is away, with the PC's
// own instructions and checks (@nexus/types note-genre-ai.ts) — the first
// set proposed when there is none, then each note not filed yet. Written on
// the phone at once; the genres and each note's place go to the PC with the
// sync (local-sync.ts: `note_genre`, `classifiedHere`), which takes them
// without asking an AI again. Mel, 2026-10-17: each note summed up in a
// fiche too, new or completed, as on the PC (note-genre-service.ts) — the
// fiche goes with its `sourceIds`, Mel's note « Pour NEXUS ».

const LIMIT = 30;
const alive = Q.where('deleted', Q.notEq(true));

function touch(record: { syncKey: string | null; pendingSync: boolean; updatedAt: Date }): void {
  record.syncKey = newId();
  record.pendingSync = true;
  record.updatedAt = new Date();
}

// A genre by name (case aside), created 'proposed' when missing.
async function genreNamed(genres: NoteGenreModel[], name: string, description: string): Promise<string> {
  const clean = genreName(name);
  const existing = genres.find((genre) => genre.name.toLocaleLowerCase('fr') === clean.toLocaleLowerCase('fr'));
  if (existing) return existing.id;
  const created = await database.get<NoteGenreModel>('note_genres').create((genre) => {
    genre._raw.id = newId();
    genre.name = clean;
    genre.description = description.slice(0, 300);
    genre.status = 'proposed';
    genre.color = nextGenreColor(genres.map((g) => g.color));
    genre.deleted = false;
    touch(genre);
  });
  genres.push(created);
  return created.id;
}

let running: Promise<number> | null = null;

// The first set of genres, or the notes not filed yet. Resolves to how many
// genres were proposed or notes filed (0 when the PC is there: it does it).
export function classifyPendingHere(): Promise<number> {
  running ??= (async () => {
    try {
      if ((await aiRoute()) !== 'gemini') return 0;
      const name = await myFirstName();
      const genres = await database.get<NoteGenreModel>('note_genres').query(alive).fetch();
      if (genres.length === 0) return proposeHere(genres, name);
      const active = genres.filter((genre) => genre.status === 'active');
      if (active.length === 0) return 0;
      const notes = database.get<NoteModel>('notes');
      // The oldest first: a note may complete the fiche the one before wrote.
      const pending = (
        await notes
          .query(
            alive,
            Q.where('classified_at', null),
            Q.where('pending_transcription', false),
            Q.sortBy('created_at', Q.asc),
            Q.take(LIMIT),
          )
          .fetch()
      ).filter((note) => !note.sourceIds?.length);
      const activeIds = new Set(active.map((genre) => genre.id));
      const genreNames = new Map(genres.map((genre) => [genre.id, genre.name]));
      let done = 0;
      for (const note of pending) {
        if (!note.content.trim()) continue;
        const all = (
          await notes.query(alive, Q.where('archived_at', null), Q.sortBy('updated_at', Q.desc)).fetch()
        ).filter((other) => other.sourceIds?.length);
        // Mel, 2026-10-21: « Mes papiers » and the shopping list always among them.
        const recent = all.slice(0, FICHE_CANDIDATES);
        const fiches = [...all.filter((other) => isPinnedFiche(other.content) && !recent.includes(other)), ...recent];
        const verdict = parseFileNoteReply(
          await geminiJson(
            // Mel, 2026-11-25: the fiches and genres in the app's language.
            everyFrenchInAppLanguage(
              fileNotePrompt(
              active,
              fiches.map((fiche) => ({
                id: fiche.id,
                content: fiche.content,
                genre: (fiche.genreId && genreNames.get(fiche.genreId)) || null,
              })),
              { id: note.id, content: note.content, writtenOn: livedDayKey(note.createdAt) },
              name,
              livedDayKey(),
              ),
            ),
            everyFrenchInAppLanguage(genreSystem(name)),
            FILE_NOTE_SCHEMA,
          ),
          note.id,
        );
        await database.write(async () => {
          if (note.classifiedAt) return;
          const placed = placeNote(verdict, activeIds);
          const options = placed.newGenre
            ? [await genreNamed(genres, placed.newGenre.name, placed.newGenre.description), ...placed.options]
            : placed.options;
          // Mel's own choice (a star, an answer to the app) is never overridden
          // — sent with the note, or already there before any filing.
          const chosen = note.choice?.importance ?? (note.importance as NoteImportance) ?? null;
          const mel = chosen !== null;
          const action = ficheAction(verdict, fiches, chosen);
          const now = new Date();
          if (action.kind === 'merge') {
            const target = fiches.find((fiche) => fiche.id === action.targetId)!;
            await target.update((n) => {
              n.content = action.text;
              n.sourceIds = [...(n.sourceIds ?? []), note.id];
              if (!n.choice?.importance) n.importance = strongerImportance(n.importance, action.importance);
              touch(n);
            });
          } else if (action.kind === 'new') {
            await notes.create((n) => {
              n._raw.id = newId();
              n.content = action.text;
              n.tags = [];
              n.language = null;
              n.audioPath = null;
              n.pendingTranscription = false;
              n.deleted = false;
              n.sourceIds = [note.id];
              n.importance = action.importance;
              n.genreId = placed.genreId;
              n.genreProposal = options.length > 0 ? { options } : null;
              n.classifiedAt = now;
              // Never read by the sort: Mel's note is (no task made twice).
              n.sortedAt = now;
              touch(n);
            });
          }
          await note.update((n) => {
            if (action.kind === 'none') {
              if (!mel) n.importance = verdict.importance;
              n.genreProposal = options.length > 0 ? { options } : null;
            } else {
              // Summed up: kept « Pour NEXUS », the fiche carries the hesitation.
              n.importance = 'app';
              n.genreProposal = null;
            }
            n.genreId = placed.genreId;
            n.classifiedAt = now;
            touch(n);
          });
          done += 1;
        });
      }
      return done;
    } catch (err) {
      // Gemini away, a quota, a malformed answer: tried again later (or by the PC).
      console.warn('classify-here: not filed', err);
      return 0;
    } finally {
      running = null;
    }
  })();
  return running;
}

// No genre yet: a first set (4–8) drawn from the phone's notes, 'proposed'.
async function proposeHere(genres: NoteGenreModel[], name: string | null): Promise<number> {
  const notes = await database
    .get<NoteModel>('notes')
    .query(alive, Q.where('pending_transcription', false), Q.sortBy('created_at', Q.desc), Q.take(GENRE_SAMPLE_NOTES))
    .fetch();
  if (notes.length === 0) return 0;
  const proposed = parseInitialGenres(
    await geminiJson(
      everyFrenchInAppLanguage(
        initialGenresPrompt(
          notes.map((note) => note.content),
          name,
        ),
      ),
      everyFrenchInAppLanguage(genreSystem(name)),
      INITIAL_GENRES_SCHEMA,
    ),
  ).slice(0, 8);
  await database.write(async () => {
    for (const genre of proposed) await genreNamed(genres, genre.name, genre.description);
  });
  return proposed.length;
}
