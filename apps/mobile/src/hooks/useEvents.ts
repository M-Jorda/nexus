import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CalendarRangeResponse, CreateEventRequest, Event, UpdateEventRequest } from '@nexus/types';
import * as eventsRepo from '../offline/events-repo';
import { refreshCalendarWidget } from '../widgets/calendar-widget/widget-task-handler';
import * as calendarRepo from '../offline/calendar-repo';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';

// Story 10.8: the home-screen calendar widget only otherwise refreshes on
// Android's 30-minute periodic floor — best-effort so a widget-refresh
// failure (e.g. no widget installed) never surfaces as a mutation error.
function refreshCalendarWidgetBestEffort(): void {
  void refreshCalendarWidget().catch(() => undefined);
}

// Story 26.6: events live on the phone (offline/events-repo.ts), written
// there and sent by the sync; the widget reads the same table.
export function useEventsRange(from: string, to: string) {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['events', 'list', from, to], queryFn: () => eventsRepo.listEventsBetween(from, to) });
}

// Mel, 2026-10-21 — the days events fall on, recurring ones expanded.
export function useOccurrencesRange(from: string, to: string) {
  useRefreshLocalOnSync();
  return useQuery({
    queryKey: ['events', 'occurrences', from, to],
    queryFn: () => eventsRepo.listOccurrencesBetween(from, to),
  });
}

function useInvalidateEvents() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      // Prefix match: every range query, whichever month is open.
      queryClient.invalidateQueries({ queryKey: ['events'] }),
      queryClient.invalidateQueries({ queryKey: ['calendar'] }),
    ]).finally(refreshCalendarWidgetBestEffort);
}

// Always resolves to the created Event (callers attach mentions to it).
export function useCreateEvent() {
  const invalidate = useInvalidateEvents();
  return useMutation({
    mutationFn: (input: CreateEventRequest): Promise<Event> => eventsRepo.createEvent(input),
    onSuccess: invalidate,
  });
}

export function useUpdateEvent() {
  const invalidate = useInvalidateEvents();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string } & UpdateEventRequest) => eventsRepo.updateEvent(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteEvent() {
  const invalidate = useInvalidateEvents();
  return useMutation({
    mutationFn: (id: string) => eventsRepo.deleteEvent(id),
    onSuccess: invalidate,
  });
}

// Story 27.2: the whole calendar of a range from the phone's tables — the
// events, domains, checks (by hand and by rule), birthdays and the Feu
// deadline (offline/calendar-repo.ts::localCalendarRange).
export function useCalendarRange(from: string, to: string) {
  useRefreshLocalOnSync();
  return useQuery({
    queryKey: ['calendar', from, to],
    queryFn: () => calendarRepo.localCalendarRange(from, to),
  });
}

// One occurrence checked or unchecked by hand — shown at once, re-read after.
export function useToggleCompletion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, date, done }: { eventId: string; date: string; done: boolean }) =>
      calendarRepo.setCompletion(eventId, date, done),
    onMutate: async ({ eventId, date, done }) => {
      await queryClient.cancelQueries({ queryKey: ['calendar'] });
      const key = `${eventId}:${date}`;
      const previous = queryClient.getQueriesData<CalendarRangeResponse>({ queryKey: ['calendar'] });
      for (const [queryKey, data] of previous) {
        if (!data) continue;
        const completions = data.completions.filter((completion) => completion.key !== key);
        queryClient.setQueryData<CalendarRangeResponse>(queryKey, {
          ...data,
          completions: done ? [...completions, { key, source: 'manual' }] : completions,
        });
      }
      return { previous };
    },
    onError: (_err, _vars, context) => {
      for (const [queryKey, data] of context?.previous ?? []) queryClient.setQueryData(queryKey, data);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['calendar'] }),
  });
}

export function useSaveCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id?: string; name: string; color: string }) => calendarRepo.saveCategory(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['calendar'] }),
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => calendarRepo.deleteCategory(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['calendar'] }),
  });
}
