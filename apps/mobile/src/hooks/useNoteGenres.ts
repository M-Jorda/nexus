import { useState } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { NoteChoice } from '@nexus/types';
import * as notesRepo from '../offline/notes-repo';
import { hydrateLocal } from '../offline/local-sync';
import { noteGenresApi } from '../api/note-genres.api';
import { notesAiApi } from '../api/notes-ai.api';
import { runSync } from '../offline/sync-executor';
import { canReachPc } from '../offline/can-reach-pc';
import { database } from '../offline/database';
import { classifyPendingHere } from '../ai/classify-here';
import { sortPendingHere } from '../ai/sort-here';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';

// Mel, 2026-10-05 — Esprit's genres (read on the phone) and Mel's choices.
export function useNoteGenres() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['note-genres'], queryFn: notesRepo.listGenres });
}

export function useSetNoteChoice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, choice }: { id: string; choice: NoteChoice }) => notesRepo.setNoteChoice(id, choice),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notes'] }),
  });
}

// The PC's AI files the notes (or proposes the first genres) in a minute or
// two: the screen reads the PC again a few times meanwhile.
const RECHECK_MS = [30_000, 60_000, 90_000, 150_000];

function refresh(queryClient: QueryClient): Promise<unknown> {
  return hydrateLocal()
    .catch(() => undefined)
    .then(() =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['note-genres'] }),
        queryClient.invalidateQueries({ queryKey: ['notes'] }),
      ]),
    );
}

function recheckSoon(queryClient: QueryClient, onDone?: () => void): void {
  for (const delay of RECHECK_MS) {
    setTimeout(() => {
      void refresh(queryClient).finally(() => {
        if (delay === RECHECK_MS[RECHECK_MS.length - 1]) onDone?.();
      });
    }, delay);
  }
}

export function useClassifyNow() {
  const queryClient = useQueryClient();
  const [waiting, setWaiting] = useState(false);
  const mutation = useMutation({
    // Mel, 2026-10-12: the PC away, Gemini files them here at once.
    mutationFn: async (): Promise<'pc' | 'here'> => {
      if (canReachPc()) {
        await noteGenresApi.classify();
        return 'pc';
      }
      await classifyPendingHere();
      return 'here';
    },
    onSuccess: (by) => {
      if (by === 'here') {
        void refresh(queryClient);
        return;
      }
      setWaiting(true);
      recheckSoon(queryClient, () => setWaiting(false));
    },
  });
  return { ...mutation, waiting };
}

// Mel, 2026-11-02 — the old notes hidden without a fiche, read again by the
// PC's AI, once (needs the PC: it holds what they were filed from).
const REREAD_KEY = 'notes.reread.2026-11-02';
export function useRereadOldNotes() {
  const queryClient = useQueryClient();
  const { data: done = true } = useQuery({
    queryKey: ['note-genres', 'reread-done'],
    queryFn: async () => (await database.localStorage.get<string>(REREAD_KEY).catch(() => null)) === '1',
  });
  const mutation = useMutation({
    mutationFn: async (): Promise<number> => {
      await runSync();
      return noteGenresApi.reread();
    },
    onSuccess: async () => {
      await database.localStorage.set(REREAD_KEY, '1');
      await queryClient.invalidateQueries({ queryKey: ['note-genres', 'reread-done'] });
      recheckSoon(queryClient);
    },
  });
  return { ...mutation, done };
}

// Mel, 2026-10-12 — an edit of the genres, written on the phone (with or
// without the PC) and sent by the sync; then the notes it freed are filed
// again (by the PC's AI, or here by Gemini when the PC is away).
export function useGenreAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (run: (api: typeof notesRepo.localGenreApi) => Promise<unknown>) => run(notesRepo.localGenreApi),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['note-genres'] }),
        queryClient.invalidateQueries({ queryKey: ['notes'] }),
      ]);
      if (!canReachPc()) {
        await classifyPendingHere();
        await refresh(queryClient);
        return;
      }
      recheckSoon(queryClient);
    },
  });
}

// Mel, 2026-10-06 — « Traiter maintenant »: the phone's notes sent first,
// then every note still waiting sorted by the PC's AI (no hourly wait).
export function useSortNow() {
  const queryClient = useQueryClient();
  const [waiting, setWaiting] = useState(false);
  const mutation = useMutation({
    // Mel, 2026-10-12: the PC away, Gemini sorts them here at once.
    mutationFn: async (): Promise<'pc' | 'here'> => {
      if (!canReachPc()) {
        await sortPendingHere();
        return 'here';
      }
      await runSync();
      await notesAiApi.sortPending();
      return 'pc';
    },
    onSuccess: (by) => {
      if (by === 'here') {
        void refresh(queryClient);
        return;
      }
      setWaiting(true);
      recheckSoon(queryClient, () => setWaiting(false));
    },
  });
  return { ...mutation, waiting };
}

// « Retraiter avec l'IA »: what the AI drew from the note undone, sorted again.
export function useResortNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => notesAiApi.resort(id),
    onSuccess: async () => {
      await refresh(queryClient);
      recheckSoon(queryClient);
    },
  });
}
