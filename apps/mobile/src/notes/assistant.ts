import * as FileSystem from 'expo-file-system/legacy';
import type { Note } from '@nexus/types';
import { createNote, deleteNote, listNotes, updateNote } from '../offline/notes-repo';
import { copyRows } from '../offline/restore';
import { newId } from '../offline/id';
import { dropFileCopy, queueFileCopy } from '../lib/file-copies';
import { holdsWord } from '../lib/search-words';
import {
  changeOp,
  createOp,
  dayName,
  deleteOp,
  list,
  oneLine,
  short,
  STRING,
  text,
  type AssistantFile,
  type AssistantItem,
  type AssistantProvider,
  type Op,
} from '../assistant/kit';
import { L } from '../i18n';

// Mel, 2026-11-04 — Notes for the assistant: the latest notes and those
// about the request (one more look when the AI asks), new notes and lists,
// and a joined file's own note « Pour NEXUS ».

const fold = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '');

// Notes holding the most of these words, newest first among equals.
function notesAbout(notes: Note[], words: string[], max: number): Note[] {
  if (words.length === 0) return [];
  return notes
    .map((note) => {
      const folded = fold(note.content);
      return { note, score: words.filter((word) => holdsWord(folded, word)).length };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.note.createdAt.localeCompare(a.note.createdAt))
    .slice(0, max)
    .map((entry) => entry.note);
}

function noteItem(note: Note): AssistantItem {
  const label = L().assistant.item.note(dayName(note.createdAt.slice(0, 10)), short(oneLine(note.content), 40));
  return {
    label,
    change: (change): Op | null => {
      const action = text(change.action, 10);
      if (action === 'delete') {
        return deleteOp(
          label,
          () => copyRows('notes', [note.id]),
          () => deleteNote(note.id),
        );
      }
      const content = text(change.content, 10_000);
      if (action !== 'update' || !content || content === note.content) return null;
      if (note.archivedAt) {
        // Mel, 2026-10-21 — « il a ajouté à ma liste de course, mais sur une
        // note archivée »: an archived note is never changed; what was added
        // goes into a new note under its title (the PC files it with its
        // fiche, if there is one).
        const before = new Set(note.content.split('\n').map((line) => line.trim()));
        const added = content
          .split('\n')
          .map((line) => line.trim())
          .filter((line) => line && !before.has(line));
        if (added.length === 0) return null;
        const fresh = [oneLine(note.content.split('\n')[0] ?? '').slice(0, 80), ...added].filter(Boolean).join('\n');
        return {
          label: L().assistant.made.newNote(short(oneLine(fresh))),
          destructive: false,
          run: async () => {
            const created = await createNote(fresh);
            return { label: L().assistant.made.note(short(oneLine(fresh))), undo: () => deleteNote(created.id) };
          },
        };
      }
      return changeOp(
        label,
        () => updateNote(note.id, content),
        L().assistant.made.noteChanged(short(oneLine(content))),
        () => updateNote(note.id, note.content),
      );
    },
  };
}

// The file kept with its note, in the app's own folder.
async function keepFileCopy(file: AssistantFile, noteId: string): Promise<string | null> {
  const dir = `${FileSystem.documentDirectory}attachments/`;
  const extension = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')) : '';
  const target = `${dir}${noteId}${extension}`;
  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    await FileSystem.copyAsync({ from: file.uri, to: target });
    return target;
  } catch {
    return null;
  }
}

export const notesAssistant: AssistantProvider = {
  feature: 'notes',
  searches: true,
  schema: {
    notes: {
      type: 'ARRAY',
      items: { type: 'OBJECT', properties: { content: STRING }, required: ['content'] },
    },
  },
  changeFields: { content: STRING },
  // The latest notes, then those about the request's words (and the words
  // asked for on a second look), without the same note twice.
  read: async ({ words, second, kept, ref }) => {
    const notes = await listNotes().catch(() => [] as Note[]);
    const noteIds = new Set(kept instanceof Set ? (kept as Set<string>) : []);
    for (const note of [...notes.slice(0, 5), ...notesAbout(notes, words, second ? 12 : 8)]) noteIds.add(note.id);
    // Mel, 2026-10-21: what a note is, so the AI completes the right one.
    const summed = new Set(notes.flatMap((note) => note.sourceIds ?? []));
    const tag = (note: Note) =>
      note.archivedAt
        ? ' [archivée]'
        : note.sourceIds?.length
          ? ' [fiche]'
          : summed.has(note.id)
            ? ' [résumée dans une fiche]'
            : '';
    return {
      lines: [
        '\nNotes (ref | date | texte) :',
        notes
          .filter((note) => noteIds.has(note.id))
          .map(
            (note) =>
              `${ref('N', noteItem(note))} | ${note.createdAt.slice(0, 10)}${tag(note)} | ${short(oneLine(note.content), 500)}`,
          )
          .join('\n') || '(aucune trouvée)',
      ],
      kept: noteIds,
    };
  },
  creates: (who) => [
    `- notes : une note pour plus tard, écrite comme ${who} l'aurait écrite (content). Une liste (courses, choses à faire ou à emporter) : un article par ligne « - [ ] article ».`,
    "- Pour compléter une note (une liste, un sujet), change sa fiche [fiche] plutôt qu'une note [résumée dans une fiche]. Ne change JAMAIS une note [archivée] : crée une nouvelle note (notes) avec un titre adapté en première ligne (ex. « Liste de courses ») et seulement ce qui est demandé.",
    `Ses notes « Pour NEXUS » (les fichiers lus par l'app — papiers, billets, contrats —, ses réponses à l'app) font partie de ses données : un numéro, une référence, une adresse ou une date s'y trouvent souvent. Réponds avec ce qu'elles disent, en citant leur ref.`,
  ],
  changes: 'content — le texte complet nouveau — pour une note',
  build: (answer, { skip }) =>
    list(answer.notes).flatMap((note) => {
      const content = text(note.content, 5_000);
      if (!content) {
        skip();
        return [];
      }
      return [
        createOp(L().assistant.made.note(short(content)), async () => {
          const created = await createNote(content);
          return () => deleteNote(created.id);
        }),
      ];
    }),
  // Mel, 2026-10-12 — the file's own note, « Pour NEXUS » — never among the
  // notes to sort; filed by the AI like any note (« Mes papiers »…).
  keepFile: (file, summary) => {
    const content = `📎 ${file.name}${summary ? `\n${summary}` : ''}`;
    return createOp(L().assistant.made.file(file.name), async () => {
      const created = await createNote(content);
      const kept = await keepFileCopy(file, created.id);
      // « Une copie sur le PC, toujours » (Mel, 2026-10-12): sent after the note.
      const copyId = newId();
      if (kept) {
        await queueFileCopy({ id: copyId, uri: kept, name: file.name, mimeType: file.mimeType, noteId: created.id });
      }
      return async () => {
        await dropFileCopy(copyId);
        await deleteNote(created.id);
        if (kept) await FileSystem.deleteAsync(kept, { idempotent: true });
      };
    });
  },
};
