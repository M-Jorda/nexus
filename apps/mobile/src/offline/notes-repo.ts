import { Q } from '@nozbe/watermelondb';
import { isShoppingList, newShoppingList, withItems } from '../lib/checklist';
import {
  GENRE_COLORS,
  type Dream,
  type GenreColor,
  type Note,
  type NoteChoice,
  type NoteGenre,
  type NoteImportance,
  type SearchResult,
} from '@nexus/types';
import { fold, snippetOf } from '../lib/search-snippet';
import type { DreamInput } from '../api/dreams.api';
import * as notesApi from '../api/notes.api';
import { database } from './database';
import { newId } from './id';
import { runSync } from './sync-executor';
import { canReachPc } from './can-reach-pc';
import type { NoteModel } from './models/NoteModel';
import type { DreamModel } from './models/DreamModel';
import type { NoteGenreModel } from './models/NoteGenreModel';
import { L } from '../i18n';

// Story 26.6: notes and dreams live on the phone; local-sync.ts sends them
// (a voice note with its audio) and brings the server's back (tags, the
// transcript, what was dictated online).

const alive = Q.where('deleted', Q.notEq(true));

function touch(record: { syncKey: string | null; pendingSync: boolean; updatedAt: Date }): void {
  record.syncKey = newId();
  record.pendingSync = true;
  record.updatedAt = new Date();
}

function toApiNote(record: NoteModel): Note {
  return {
    id: record.id,
    userId: '',
    content: record.content,
    tags: record.tags,
    language: record.language,
    pendingTranscription: record.pendingTranscription,
    // Story 28.1: waiting for the PC (not sent yet) or for its AI's sort.
    sortedAt: record.sortedAt ? record.sortedAt.toISOString() : null,
    pendingSync: record.pendingSync,
    // Mel, 2026-10-05: its place in Esprit; a choice not sent yet counts.
    genreId: record.choice?.genreId ?? record.genreId ?? null,
    importance: record.choice?.importance ?? asImportance(record.importance),
    classifiedAt: record.classifiedAt ? record.classifiedAt.toISOString() : null,
    genreProposal: record.choice?.genreId || record.choice?.newGenreName ? null : record.genreProposal,
    archivedAt: record.archivedAt ? record.archivedAt.toISOString() : null,
    sourceIds: record.sourceIds ?? [],
    createdAt: record.createdAt.toISOString(),
    updatedAt: (record.updatedAt?.getTime() ? record.updatedAt : record.createdAt).toISOString(),
  };
}

function asImportance(value: string | null): NoteImportance | null {
  return value === 'high' || value === 'normal' || value === 'app' ? value : null;
}

// Mel, 2026-10-05 — Mel's choice on a note (a star, a genre): shown at once,
// sent with the note (offline too); the PC applies it.
export async function setNoteChoice(id: string, choice: NoteChoice): Promise<void> {
  await database.write(async () => {
    const record = await database.get<NoteModel>('notes').find(id);
    await record.update((note) => {
      note.choice = { ...(note.choice ?? {}), ...choice };
      // Mel, 2026-10-21: « Pour NEXUS, ne pas ranger » leaves « à ranger » too.
      if (choice.genreId || choice.newGenreName || choice.importance === 'app') note.genreProposal = null;
      // Mel, 2026-10-10: archived at once on the phone too.
      if (choice.archived !== undefined) note.archivedAt = choice.archived ? new Date() : null;
      touch(note);
    });
  });
  void runSync();
}

function toApiGenre(row: NoteGenreModel): NoteGenre {
  return {
    id: row.id,
    name: row.name,
    color: (GENRE_COLORS as readonly string[]).includes(row.color) ? (row.color as GenreColor) : 'slate',
    description: row.description,
    status: row.status === 'proposed' ? 'proposed' : 'active',
    createdAt: row.createdAt.toISOString(),
    updatedAt: (row.updatedAt?.getTime() ? row.updatedAt : row.createdAt).toISOString(),
  };
}

// Esprit's genres, oldest first.
export async function listGenres(): Promise<NoteGenre[]> {
  const rows = await database.get<NoteGenreModel>('note_genres').query(alive, Q.sortBy('created_at', Q.asc)).fetch();
  return rows.map(toApiGenre);
}

// Mel, 2026-10-12 — the genres edited here, with or without the PC: the
// same calls as the PC's (api/note-genres.api.ts), written on the phone and
// sent by the sync (local-sync.ts `note_genre`; a note's new genre as its
// choice). Removing sends a genre's notes back to be filed again.
async function genreRow(id: string): Promise<NoteGenreModel> {
  const [row] = await database.get<NoteGenreModel>('note_genres').query(Q.where('id', id), alive).fetch();
  if (!row) throw new Error(L().notes.sort.genreNotFound);
  return row;
}

async function notesOf(genreId: string): Promise<NoteModel[]> {
  return database.get<NoteModel>('notes').query(alive, Q.where('genre_id', genreId)).fetch();
}

export const localGenreApi = {
  accept: async (id: string): Promise<NoteGenre> => {
    const row = await genreRow(id);
    await database.write(() =>
      row.update((genre) => {
        genre.status = 'active';
        touch(genre);
      }),
    );
    void runSync();
    return toApiGenre(row);
  },
  update: async (
    id: string,
    patch: { name?: string; color?: GenreColor; description?: string },
  ): Promise<NoteGenre> => {
    const row = await genreRow(id);
    const name = patch.name?.trim().slice(0, 40);
    if (name) {
      const others = await database.get<NoteGenreModel>('note_genres').query(alive).fetch();
      if (others.some((g) => g.id !== id && g.name.toLocaleLowerCase('fr') === name.toLocaleLowerCase('fr'))) {
        throw new Error(L().notes.sort.genreExists);
      }
    }
    await database.write(() =>
      row.update((genre) => {
        if (name) genre.name = name;
        if (patch.color) genre.color = patch.color;
        if (patch.description !== undefined) genre.description = patch.description.slice(0, 300);
        touch(genre);
      }),
    );
    void runSync();
    return toApiGenre(row);
  },
  // Its notes move into `intoId` (their choice, so the PC moves them too), then it goes.
  merge: async (id: string, intoId: string): Promise<void> => {
    if (id === intoId) return;
    const [row, into] = [await genreRow(id), await genreRow(intoId)];
    const notes = await notesOf(id);
    await database.write(async () => {
      for (const note of notes) {
        await note.update((n) => {
          n.genreId = intoId;
          n.choice = { ...(n.choice ?? {}), genreId: intoId };
          touch(n);
        });
      }
      await into.update((genre) => {
        genre.status = 'active';
        touch(genre);
      });
      await row.update((genre) => {
        genre.deleted = true;
        touch(genre);
      });
    });
    void runSync();
  },
  remove: async (id: string): Promise<void> => {
    const row = await genreRow(id);
    const notes = await notesOf(id);
    await database.write(async () => {
      for (const note of notes) {
        await note.update((n) => {
          n.genreId = null;
          n.classifiedAt = null;
          n.genreProposal = null;
          touch(n);
        });
      }
      await row.update((genre) => {
        genre.deleted = true;
        touch(genre);
      });
    });
    void runSync();
  },
};

// Newest first.
export async function listNotes(): Promise<Note[]> {
  const rows = await database.get<NoteModel>('notes').query(alive, Q.sortBy('created_at', Q.desc)).fetch();
  return rows.map(toApiNote);
}

export async function getNote(id: string): Promise<Note | null> {
  const [row] = await database.get<NoteModel>('notes').query(Q.where('id', id), alive).fetch();
  return row ? toApiNote(row) : null;
}

async function createNoteRecord(fill: (note: NoteModel) => void, id: string): Promise<NoteModel> {
  let record!: NoteModel;
  await database.write(async () => {
    record = await database.get<NoteModel>('notes').create((note) => {
      note._raw.id = id;
      note.tags = [];
      note.language = null;
      note.audioPath = null;
      note.pendingTranscription = false;
      note.deleted = false;
      fill(note);
      touch(note);
    });
  });
  void runSync();
  return record;
}

// Mel, 2026-10-12 — a note the app asked for (the Vent, the day's
// principle…): « Pour NEXUS » from the start, never among the notes to sort.
const FOR_APP: NoteChoice = { importance: 'app' };

export async function createNote(content: string, id: string = newId(), forApp = false): Promise<Note> {
  return toApiNote(
    await createNoteRecord((note) => {
      note.content = content;
      if (forApp) note.choice = FOR_APP;
    }, id),
  );
}

// Story 3.3: a voice note without its transcript yet (`content: ''`, the
// server's own placeholder), or with the phone's own transcript.
export async function createVoiceNote(
  audioUri: string,
  id: string = newId(),
  content = '',
  forApp = false,
): Promise<string> {
  await createNoteRecord((note) => {
    note.content = content;
    note.audioPath = audioUri;
    note.pendingTranscription = true;
    if (forApp) note.choice = FOR_APP;
  }, id);
  return id;
}

// A dictation uploaded straight to the PC (lib/voice-note.ts): the server
// made the note; this local copy, already synced, shows it at once and
// waits for its transcript (refreshTranscriptions) — the snapshot then
// updates this very row (same id).
export async function addUploadedVoiceNote(id: string, content = '', forApp = false): Promise<void> {
  await database.write(async () => {
    const [existing] = await database.get<NoteModel>('notes').query(Q.where('id', id)).fetch();
    if (existing) return;
    await database.get<NoteModel>('notes').create((note) => {
      note._raw.id = id;
      note.content = content;
      note.tags = [];
      note.language = null;
      note.audioPath = null;
      note.pendingTranscription = true;
      // The PC filed it already (routes/ai/transcribe.ts): nothing to send.
      if (forApp) note.importance = 'app';
      note.deleted = false;
      note.syncKey = '';
      note.pendingSync = false;
      note.updatedAt = new Date();
    });
  });
}

export async function updateNote(id: string, content: string): Promise<Note> {
  let record!: NoteModel;
  await database.write(async () => {
    record = await database.get<NoteModel>('notes').find(id);
    await record.update((note) => {
      note.content = content;
      touch(note);
    });
  });
  void runSync();
  return toApiNote(record);
}

export async function deleteNote(id: string): Promise<void> {
  await database.write(async () => {
    const record = await database.get<NoteModel>('notes').find(id);
    await record.update((note) => {
      note.deleted = true;
      touch(note);
    });
  });
  void runSync();
}

// A voice note sent and waiting for its transcript: re-read from the PC one
// by one (the whole snapshot would be too heavy to poll).
export async function refreshTranscriptions(): Promise<void> {
  if (!canReachPc()) return;
  const waiting = await database
    .get<NoteModel>('notes')
    .query(Q.where('pending_transcription', true), Q.where('pending_sync', false), alive)
    .fetch();
  for (const record of waiting) {
    const remote = await notesApi.get(record.id).catch(() => null);
    if (!remote || remote.pendingTranscription) continue;
    await database.write(async () => {
      // Edited meanwhile: its own push comes first.
      if (record.pendingSync) return;
      await record.update((note) => {
        note.content = remote.content;
        note.tags = remote.tags;
        note.language = remote.language;
        note.pendingTranscription = false;
        note.audioPath = null;
        note.sortedAt = remote.sortedAt ? new Date(remote.sortedAt) : null;
      });
    });
  }
}

// ---------------------------------------------------------------- dreams

function toApiDream(record: DreamModel): Dream {
  return {
    id: record.id,
    userId: '',
    title: record.title,
    narrative: record.narrative,
    emotions: record.emotions,
    symbols: record.symbols,
    clarityRating: record.clarityRating,
    createdAt: record.createdAt.toISOString(),
    updatedAt: (record.updatedAt?.getTime() ? record.updatedAt : record.createdAt).toISOString(),
  };
}

// Mel, 2026-10-10 — « supprimer l'onglet rêves… garde rien »: the phone's
// copies go once, for good (the PC deleted its own; nothing is sent).
const DREAMS_PURGED_KEY = 'dreams.purged.v1';

export async function purgeLocalDreams(): Promise<number> {
  if ((await database.localStorage.get<boolean>(DREAMS_PURGED_KEY)) === true) return 0;
  const rows = await database.get<DreamModel>('dreams').query().fetch();
  await database.write(async () => {
    await database.batch(...rows.map((row) => row.prepareDestroyPermanently()));
  });
  await database.localStorage.set(DREAMS_PURGED_KEY, true);
  return rows.length;
}

export async function listDreams(): Promise<Dream[]> {
  const rows = await database.get<DreamModel>('dreams').query(alive, Q.sortBy('created_at', Q.desc)).fetch();
  return rows.map(toApiDream);
}

export async function getDream(id: string): Promise<Dream | null> {
  const [row] = await database.get<DreamModel>('dreams').query(Q.where('id', id), alive).fetch();
  return row ? toApiDream(row) : null;
}

export async function saveDream(id: string | undefined, input: DreamInput): Promise<Dream> {
  let record!: DreamModel;
  await database.write(async () => {
    const fill = (dream: DreamModel): void => {
      dream.title = input.title?.trim() ? input.title.trim() : null;
      dream.narrative = input.narrative;
      dream.emotions = input.emotions;
      dream.symbols = input.symbols;
      dream.clarityRating = input.clarityRating ?? null;
      touch(dream);
    };
    if (id) {
      record = await database.get<DreamModel>('dreams').find(id);
      await record.update(fill);
      return;
    }
    record = await database.get<DreamModel>('dreams').create((dream) => {
      dream._raw.id = newId();
      dream.deleted = false;
      fill(dream);
    });
  });
  void runSync();
  return toApiDream(record);
}

export async function deleteDream(id: string): Promise<void> {
  await database.write(async () => {
    const record = await database.get<DreamModel>('dreams').find(id);
    await record.update((dream) => {
      dream.deleted = true;
      touch(dream);
    });
  });
  void runSync();
}

// ---------------------------------------------------------------- search (Story 28.2)

// Away from the PC: every word in a note, or a dream's title and story;
// newest first.
export async function searchLocally(query: string): Promise<SearchResult[]> {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const matches = (text: string) => {
    const folded = fold(text);
    return words.every((word) => folded.includes(word));
  };
  const [notes, dreams] = await Promise.all([
    database.get<NoteModel>('notes').query(alive).fetch(),
    database.get<DreamModel>('dreams').query(alive).fetch(),
  ]);
  const results: SearchResult[] = [];
  for (const note of notes) {
    if (matches(note.content)) {
      results.push({
        id: note.id,
        type: 'note',
        label: null,
        snippet: snippetOf(note.content, words),
        createdAt: note.createdAt.toISOString(),
      });
    }
  }
  for (const dream of dreams) {
    const text = [dream.title, dream.narrative].filter(Boolean).join(' — ');
    if (matches(text)) {
      results.push({
        id: dream.id,
        type: 'dream',
        label: dream.title,
        snippet: snippetOf(text, words),
        createdAt: dream.createdAt.toISOString(),
      });
    }
  }
  return results.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50);
}

// Mel, 2026-10-21 — « ajoute X à ma liste de courses » from the dictation:
// straight into the list, on the phone (no AI to wait for) — its fiche
// first, else a note, never an archived one; a new « Liste de courses »
// when there is none. Returns the note and how many items were new.
export async function addToShoppingList(items: string[]): Promise<{ id: string; added: number }> {
  const lists = (await listNotes())
    .filter((note) => !note.archivedAt && isShoppingList(note.content))
    .sort(
      (a, b) =>
        Number(Boolean(b.sourceIds?.length)) - Number(Boolean(a.sourceIds?.length)) ||
        b.updatedAt.localeCompare(a.updatedAt),
    );
  const list = lists[0];
  if (!list) {
    const created = await createNote(newShoppingList(items));
    return { id: created.id, added: items.length };
  }
  const next = withItems(list.content, items);
  if (next === list.content) return { id: list.id, added: 0 };
  await updateNote(list.id, next);
  return { id: list.id, added: next.split('\n').length - list.content.replace(/\s+$/, '').split('\n').length };
}
