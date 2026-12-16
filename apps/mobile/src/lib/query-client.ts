import { onlineManager, QueryClient, type Query } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
// SDK 54+: the classic functions live in /legacy.
import * as FileSystem from 'expo-file-system/legacy';
import type { EventKind, SaveTaskRequest, UpdateNutritionTargetsRequest, UpdatePersonalInfoRequest } from '@nexus/types';
import * as memoireApi from '../api/memoire.api';
import * as userApi from '../api/user.api';
import * as voiesApi from '../api/voies.api';
import { getIsConnected, onConnectivityChange } from '../offline/network-monitor';
import { EDITION } from '../features';

// Mel, 2026-09-26 — NEXUS works away from the PC:
// - React Query's "online" is "the PC answers" (network-monitor.ts);
// - what was last seen (Tête, Voies, coach, recipes…) is kept on the phone
//   and shown at once, offline or on a cold start;
// - some writes (tasks, the evening examen, a socle's learning, the profile
//   and the daily targets, Mémoire's undo / reviewed / keep / dismiss /
//   revision kind) wait in a queue, saved with the cache, and are sent when
//   the PC answers again.

const DAY = 24 * 60 * 60 * 1000;
export const PERSIST_MAX_AGE = 30 * DAY;

onlineManager.setEventListener((setOnline) => {
  setOnline(getIsConnected());
  return onConnectivityChange(setOnline);
});

export const queryClient = new QueryClient({
  defaultOptions: {
    // Reads always run: the offline-first ones read WatermelonDB when the
    // PC is away, the others fail at once (api/client.ts) and keep their
    // cached data. Writes run too — most have their own offline path.
    queries: { networkMode: 'always', gcTime: PERSIST_MAX_AGE },
    mutations: { networkMode: 'always' },
  },
});

// Queued writes: paused while the PC is away, resumed (even after a restart,
// from the saved cache) when it answers. Their functions live here, not in
// the hooks, so a resumed mutation still knows what to call.
const QUEUED = { networkMode: 'online' as const, gcTime: PERSIST_MAX_AGE };
queryClient.setMutationDefaults(['tasks', 'save'], {
  ...QUEUED,
  mutationFn: ({ id, input }: { id?: string; input: SaveTaskRequest }) =>
    id ? memoireApi.tasks.update(id, input) : memoireApi.tasks.create(input),
});
queryClient.setMutationDefaults(['tasks', 'delete'], {
  ...QUEUED,
  mutationFn: (id: string) => memoireApi.tasks.remove(id),
});
// Mel, 2026-10-02 — the profile (steps goal included) and the daily targets,
// shown at once from the phone's copy (useUser.ts); the PC's copy is read
// again once it has answered.
const PROFILE_SENT = { onSettled: () => queryClient.invalidateQueries({ queryKey: ['user', 'me'] }) };
queryClient.setMutationDefaults(['user', 'personal-info'], {
  ...QUEUED,
  ...PROFILE_SENT,
  mutationFn: (input: UpdatePersonalInfoRequest) => userApi.updatePersonalInfo(input),
});
queryClient.setMutationDefaults(['user', 'nutrition-targets'], {
  ...QUEUED,
  ...PROFILE_SENT,
  mutationFn: (input: UpdateNutritionTargetsRequest) => userApi.updateNutritionTargets(input),
});
// Mel, 2026-10-02 — Mémoire's last PC-only writes, shown at once in the
// cached lists (useMemoire.ts); once sent, Mémoire and People are read again
// (an undo can remove a fact or a person).
const MEMOIRE_SENT = {
  onSettled: () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['memoire'] }),
      queryClient.invalidateQueries({ queryKey: ['people'] }),
    ]),
};
queryClient.setMutationDefaults(['memoire', 'ai-undo'], {
  ...QUEUED,
  ...MEMOIRE_SENT,
  mutationFn: (id: string) => memoireApi.aiActions.undo(id),
});
queryClient.setMutationDefaults(['memoire', 'reviewed'], {
  ...QUEUED,
  ...MEMOIRE_SENT,
  mutationFn: (cardId: string) => memoireApi.review.markReviewed(cardId),
});
queryClient.setMutationDefaults(['memoire', 'digest-keep'], {
  ...QUEUED,
  ...MEMOIRE_SENT,
  mutationFn: ({ id, index }: { id: string; index: number }) => memoireApi.digest.keep(id, index),
});
queryClient.setMutationDefaults(['memoire', 'coach-dismiss'], {
  ...QUEUED,
  ...MEMOIRE_SENT,
  mutationFn: (alertId: string) => memoireApi.coach.dismiss(alertId),
});
queryClient.setMutationDefaults(['memoire', 'event-kind'], {
  ...QUEUED,
  ...MEMOIRE_SENT,
  mutationFn: ({ eventId, kind }: { eventId: string; kind: EventKind | null }) =>
    memoireApi.revision.setKind(eventId, kind),
});
// A dictation queued offline reaches the PC through the sync, maybe after
// this: a "note not found" is retried a while.
const AFTER_SYNC = { retry: 6, retryDelay: 20_000 };
queryClient.setMutationDefaults(['practice', 'examen'], {
  ...QUEUED,
  ...AFTER_SYNC,
  mutationFn: (noteId: string) => voiesApi.practice.examen(noteId),
});
queryClient.setMutationDefaults(['practice', 'learning'], {
  ...QUEUED,
  ...AFTER_SYNC,
  mutationFn: ({ habitId, noteId }: { habitId: string; noteId: string }) => voiesApi.practice.learning(habitId, noteId),
});

// Search results, the graph and the chat are not worth keeping; nor Health
// Connect's readings (read again on the phone in an instant — and a Date in
// them came back a string from the disk: 2026-10-01 crash).
// Nor the latest APK (asked again at start: a stale « nothing » would hide
// the card a notification just announced).
const NOT_KEPT = new Set(['search', 'graph', 'chat', 'health', 'app']);
export function shouldKeepQuery(query: Query): boolean {
  return query.state.status === 'success' && !query.queryKey.some((part) => NOT_KEPT.has(String(part)));
}

const CACHE_FILE = `${FileSystem.documentDirectory}query-cache.json`;
export const queryPersister = createAsyncStoragePersister({
  // The web demo keeps nothing (Mel, 2026-11-07: « tout s'efface »).
  storage:
    EDITION === 'demo'
      ? { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined }
      : {
          getItem: async () => {
            const info = await FileSystem.getInfoAsync(CACHE_FILE);
            return info.exists ? FileSystem.readAsStringAsync(CACHE_FILE) : null;
          },
          setItem: (_key: string, value: string) => FileSystem.writeAsStringAsync(CACHE_FILE, value),
          removeItem: () => FileSystem.deleteAsync(CACHE_FILE, { idempotent: true }),
        },
  throttleTime: 2_000,
});
