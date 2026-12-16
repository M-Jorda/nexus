import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Note } from '@nexus/types';
import * as notesRepo from '../offline/notes-repo';
import { newId } from '../offline/id';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';

// Story 26.6: notes live on the phone (offline/notes-repo.ts) — written and
// read there, sent by the sync. A voice note waiting for its transcript is
// re-read from the PC every few seconds (Mel, 2026-09-25: it stayed
// "Transcription en attente" until another note was created).
const PENDING_POLL_MS = 4000;

export function useNotesList() {
  useRefreshLocalOnSync();
  return useQuery({
    queryKey: ['notes', 'list'],
    queryFn: async () => {
      await notesRepo.refreshTranscriptions().catch(() => undefined);
      return notesRepo.listNotes();
    },
    refetchInterval: (query) =>
      (query.state.data as Note[] | undefined)?.some((note) => note.pendingTranscription) ? PENDING_POLL_MS : false,
  });
}

export function useNote(id: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['notes', 'detail', id],
    queryFn: async () => {
      await notesRepo.refreshTranscriptions().catch(() => undefined);
      const note = await notesRepo.getNote(id);
      if (!note) throw new Error('Note not found');
      return note;
    },
    refetchInterval: (query) =>
      (query.state.data as Note | undefined)?.pendingTranscription ? PENDING_POLL_MS : false,
    enabled: options?.enabled ?? true,
  });
}

// Story 3.3: a voice note recorded with its audio (the dictation screen, the
// home-screen widget, away from the PC); `content`: the phone's own
// transcript, if any.
export function createVoiceNoteOffline(
  audioUri: string,
  id: string = newId(),
  content = '',
  forApp = false,
): Promise<string> {
  return notesRepo.createVoiceNote(audioUri, id, content, forApp);
}

// Always resolves to the created Note (callers attach mentions to it).
// `forApp`: a note the app asked for, filed « Pour NEXUS » (Mel, 2026-10-12).
export function useCreateNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: string | { content: string; forApp: boolean }): Promise<Note> =>
      typeof input === 'string'
        ? notesRepo.createNote(input)
        : notesRepo.createNote(input.content, undefined, input.forApp),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notes'] }),
  });
}

export function useUpdateNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, content }: { id: string; content: string }) => notesRepo.updateNote(id, content),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notes'] }),
  });
}

export function useDeleteNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string): Promise<void> => notesRepo.deleteNote(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notes'] }),
  });
}
