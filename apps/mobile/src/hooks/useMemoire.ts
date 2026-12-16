import { Alert } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AddInterviewRequest,
  AiAction,
  Card,
  Coach,
  Digest,
  EventKind,
  Revision,
  RevisionEvent,
  Review,
  SaveApplicationRequest,
  SaveCardRequest,
  SavePlaceRequest,
  SaveTaskRequest,
  Battle,
  Task,
} from '@nexus/types';
import * as api from '../api/memoire.api';
import { useUiStore } from '../store/ui.store';
import * as memoireRepo from '../offline/memoire-repo';
import * as voiesRepo from '../offline/voies-repo';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';
import { L } from '../i18n';

// Epic 17 — Mémoire: online-first (the AI files Items on the PC), cached by
// React Query so the last lists stay readable when the PC isn't reachable.

export const STALE = 30_000;

export function useHasPc(): boolean {
  return useUiStore((state) => state.pcBaseUrl) !== null;
}

// Every Mémoire change can affect several lists (a task leaves "open" for
// "done", an undo removes a person's fact…): invalidate the whole space.
export function useInvalidateMemoire() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['memoire'] }),
      queryClient.invalidateQueries({ queryKey: ['people'] }),
    ]);
}

// Story 26.3: the Mémoire lives on the phone (offline/memoire-repo.ts).
export function useTasks(status: 'open' | 'done', options?: { refetchInterval?: () => number | false }) {
  useRefreshLocalOnSync();
  return useQuery({
    queryKey: ['memoire', 'tasks', status],
    queryFn: () => memoireRepo.listTasks(status),
    ...(options?.refetchInterval ? { refetchInterval: options.refetchInterval } : {}),
  });
}

// The lists — and the battle whose steps they are (still read from the PC
// until Story 26.4) — change at once; the local tables are re-read after.
const TASK_LISTS = [
  ['memoire', 'tasks', 'open'],
  ['memoire', 'tasks', 'done'],
  ['memoire', 'battle', 'active'],
] as const;
type TaskVars = { id?: string; input: SaveTaskRequest };

function useTaskCache() {
  const queryClient = useQueryClient();
  return {
    async snapshot() {
      await Promise.all(TASK_LISTS.map((queryKey) => queryClient.cancelQueries({ queryKey })));
      return TASK_LISTS.map((key) => [key, queryClient.getQueryData(key)] as const);
    },
    restore(saved: ReadonlyArray<readonly [readonly string[], unknown]>) {
      for (const [key, data] of saved) queryClient.setQueryData(key, data);
    },
    patch(change: (tasks: Task[]) => Task[]) {
      queryClient.setQueryData<Battle | null>(['memoire', 'battle', 'active'], (battle) => {
        if (!battle) return battle;
        const tasks = change(battle.tasks).filter((task) => task.battleId === battle.id);
        const done = tasks.filter((task) => task.done).length;
        return {
          ...battle,
          tasks,
          tasksTotal: tasks.length,
          tasksDone: done,
          progress: tasks.length ? done / tasks.length : 0,
        };
      });
    },
  };
}

export function useSaveTask() {
  const invalidate = useInvalidateMemoire();
  const cache = useTaskCache();
  return useMutation<string, Error, TaskVars, { saved: Awaited<ReturnType<typeof cache.snapshot>> }>({
    mutationFn: ({ id, input }) => memoireRepo.saveTask(id, input),
    onMutate: async ({ id, input }) => {
      const saved = await cache.snapshot();
      const now = new Date().toISOString();
      if (id) {
        cache.patch((tasks) =>
          tasks.map((task) =>
            task.id === id
              ? {
                  ...task,
                  title: input.title,
                  ...(input.dueDate !== undefined && { dueDate: input.dueDate }),
                  ...(input.dueTime !== undefined && { dueTime: input.dueTime }),
                  ...(input.done !== undefined && { done: input.done, doneAt: input.done ? now : null }),
                  ...(input.battleId !== undefined && { battleId: input.battleId }),
                  updatedAt: now,
                }
              : task,
          ),
        );
      }
      return { saved };
    },
    onError: (_err, _vars, context) => {
      if (context) cache.restore(context.saved);
      Alert.alert(L().memoire.tasks.notSaved, L().memoire.tasks.notSavedBody);
    },
    onSettled: invalidate,
  });
}

export function useDeleteTask() {
  const invalidate = useInvalidateMemoire();
  const cache = useTaskCache();
  return useMutation<void, Error, string, { saved: Awaited<ReturnType<typeof cache.snapshot>> }>({
    mutationFn: (id) => memoireRepo.deleteTask(id),
    onMutate: async (id) => {
      const saved = await cache.snapshot();
      cache.patch((tasks) => tasks.filter((task) => task.id !== id));
      return { saved };
    },
    onError: (_err, _id, context) => {
      if (context) cache.restore(context.saved);
      Alert.alert(L().memoire.tasks.notDeleted, L().memoire.tasks.notDeletedBody);
    },
    onSettled: invalidate,
  });
}

export function usePlaces() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['memoire', 'places'], queryFn: () => memoireRepo.listPlaces() });
}

export function usePlace(id: string) {
  return useQuery({
    queryKey: ['memoire', 'place', id],
    queryFn: async () => {
      const place = await memoireRepo.getPlace(id);
      if (!place) throw new Error('Place not found');
      return place;
    },
    enabled: id.length > 0,
  });
}

export function useSavePlace() {
  const invalidate = useInvalidateMemoire();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: SavePlaceRequest }) => memoireRepo.savePlace(id, input),
    onSuccess: invalidate,
  });
}

export function useDeletePlace() {
  const invalidate = useInvalidateMemoire();
  return useMutation({ mutationFn: (id: string) => memoireRepo.deletePlace(id), onSuccess: invalidate });
}

export function useFacts(subject: memoireRepo.FactSubject | null) {
  const key = subject ? ('personId' in subject ? subject.personId : subject.placeId) : '';
  return useQuery({
    queryKey: ['memoire', 'facts', key],
    queryFn: () => memoireRepo.listFacts(subject!),
    enabled: subject !== null,
  });
}

export function useAddFact() {
  const invalidate = useInvalidateMemoire();
  return useMutation({
    mutationFn: (input: { personId?: string; placeId?: string; text: string }) => memoireRepo.addFact(input),
    onSuccess: invalidate,
  });
}

export function useDeleteFact() {
  const invalidate = useInvalidateMemoire();
  return useMutation({ mutationFn: (id: string) => memoireRepo.deleteFact(id), onSuccess: invalidate });
}

export function useCards(filter: memoireRepo.CardFilter) {
  useRefreshLocalOnSync();
  return useQuery({
    queryKey: [
      'memoire',
      'cards',
      filter.kind ?? 'all',
      filter.context ?? 'all',
      filter.habitId ?? 'all',
      filter.personId ?? 'all',
    ],
    queryFn: () => memoireRepo.listCards(filter),
  });
}

export function useCard(id: string) {
  return useQuery({
    queryKey: ['memoire', 'card', id],
    queryFn: async () => {
      const card = await memoireRepo.getCard(id);
      if (!card) throw new Error('Card not found');
      return card;
    },
    enabled: id.length > 0,
  });
}

export function useSaveCard() {
  const invalidate = useInvalidateMemoire();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: SaveCardRequest }) => memoireRepo.saveCard(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteCard() {
  const invalidate = useInvalidateMemoire();
  return useMutation({ mutationFn: (id: string) => memoireRepo.deleteCard(id), onSuccess: invalidate });
}

export function useAiActions() {
  const hasPc = useHasPc();
  return useQuery({
    queryKey: ['memoire', 'ai-actions'],
    queryFn: api.aiActions.list,
    enabled: hasPc,
    staleTime: 10_000,
  });
}

// Mel, 2026-10-02 — undo, reviewed, keep, dismiss and the revision kind work
// away from the PC: shown at once in the cached lists, sent from a queue
// (lib/query-client.ts) that reads Mémoire again once they are through.
export function useUndoAiAction() {
  const queryClient = useQueryClient();
  return useMutation<AiAction, Error, string>({
    mutationKey: ['memoire', 'ai-undo'],
    onMutate: (id) => {
      const undoneAt = new Date().toISOString();
      queryClient.setQueryData<AiAction[]>(['memoire', 'ai-actions'], (actions) =>
        actions?.map((action) => (action.id === id ? { ...action, status: 'undone', undoneAt } : action)),
      );
    },
  });
}

// ── Epic 18 ──
// Story 26.4: job applications live on the phone (offline/voies-repo.ts).
export function useApplications() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['memoire', 'applications'], queryFn: () => voiesRepo.listApplications() });
}

export function useApplication(id: string) {
  return useQuery({
    queryKey: ['memoire', 'application', id],
    queryFn: async () => {
      const application = await voiesRepo.getApplication(id);
      if (!application) throw new Error('Application not found');
      return application;
    },
    enabled: id.length > 0,
  });
}

export function useSaveApplication() {
  const invalidate = useInvalidateMemoire();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: SaveApplicationRequest }) => voiesRepo.saveApplication(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteApplication() {
  const invalidate = useInvalidateMemoire();
  return useMutation({ mutationFn: (id: string) => voiesRepo.deleteApplication(id), onSuccess: invalidate });
}

export function useAddInterview() {
  const invalidate = useInvalidateMemoire();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AddInterviewRequest }) => voiesRepo.addInterview(id, input),
    onSuccess: invalidate,
  });
}

export function useRemoveInterview() {
  const invalidate = useInvalidateMemoire();
  return useMutation({
    mutationFn: ({ interviewId }: { id: string; interviewId: string }) => voiesRepo.removeInterview(interviewId),
    onSuccess: invalidate,
  });
}

export function useRevisionUpcoming() {
  const hasPc = useHasPc();
  return useQuery({
    queryKey: ['memoire', 'revision', 'upcoming'],
    queryFn: api.revision.upcoming,
    enabled: hasPc,
    staleTime: STALE,
  });
}

export function useRevision(eventId: string) {
  const hasPc = useHasPc();
  return useQuery({
    queryKey: ['memoire', 'revision', eventId],
    queryFn: () => api.revision.get(eventId),
    enabled: hasPc && eventId.length > 0,
    staleTime: STALE,
  });
}

export function useSetEventKind() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, { eventId: string; kind: EventKind | null }>({
    mutationKey: ['memoire', 'event-kind'],
    onMutate: ({ eventId, kind }) => {
      // No kind: no longer a revision, gone from the coming ones.
      queryClient.setQueryData<RevisionEvent[]>(['memoire', 'revision', 'upcoming'], (events) =>
        kind === null
          ? events?.filter((event) => event.eventId !== eventId)
          : events?.map((event) => (event.eventId === eventId ? { ...event, kind, kindSource: 'user' } : event)),
      );
    },
  });
}

export function useReview() {
  const hasPc = useHasPc();
  return useQuery({ queryKey: ['memoire', 'review'], queryFn: api.review.get, enabled: hasPc, staleTime: STALE });
}

export function useMarkReviewed() {
  const queryClient = useQueryClient();
  return useMutation<Card, Error, string>({
    mutationKey: ['memoire', 'reviewed'],
    onMutate: (cardId) => {
      queryClient.setQueryData<Review>(['memoire', 'review'], (review) =>
        review?.card?.id === cardId ? { ...review, card: null } : review,
      );
      // An event's revision list (['memoire', 'revision', eventId]).
      queryClient.setQueriesData<Revision | RevisionEvent[]>({ queryKey: ['memoire', 'revision'] }, (data) =>
        data && !Array.isArray(data) ? { ...data, items: data.items.filter((card) => card.id !== cardId) } : data,
      );
    },
  });
}

export function useDigestToday() {
  const hasPc = useHasPc();
  return useQuery({
    queryKey: ['memoire', 'digest', 'today'],
    queryFn: api.digest.today,
    enabled: hasPc,
    staleTime: STALE,
  });
}

// The kept card's id comes from the PC: until then, a placeholder marks the
// article kept.
const KEPT_PENDING = 'pending';

export function useKeepArticle() {
  const queryClient = useQueryClient();
  return useMutation<Digest, Error, { id: string; index: number }>({
    mutationKey: ['memoire', 'digest-keep'],
    onMutate: ({ id, index }) => {
      queryClient.setQueryData<Digest | null>(['memoire', 'digest', 'today'], (digest) =>
        digest?.id === id
          ? {
              ...digest,
              articles: digest.articles.map((article, i) =>
                i === index ? { ...article, keptCardId: article.keptCardId ?? KEPT_PENDING } : article,
              ),
            }
          : digest,
      );
    },
  });
}

export function useCoach() {
  const hasPc = useHasPc();
  return useQuery({ queryKey: ['memoire', 'coach'], queryFn: api.coach.get, enabled: hasPc, staleTime: STALE });
}

export function useDismissCoachAlert() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, string>({
    mutationKey: ['memoire', 'coach-dismiss'],
    onMutate: (alertId) => {
      queryClient.setQueryData<Coach>(['memoire', 'coach'], (coach) =>
        coach ? { ...coach, alerts: coach.alerts.filter((alert) => alert.id !== alertId) } : coach,
      );
    },
  });
}
