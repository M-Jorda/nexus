import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MentionEntryType, Person } from '@nexus/types';
import * as peopleRepo from '../offline/people-repo';
import type { PersonInput } from '../offline/people-repo';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';

// Story 26.6: people and mentions live on the phone (offline/people-repo.ts).
export function usePeopleList() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['people', 'list'], queryFn: () => peopleRepo.listPeople() });
}

export function usePerson(id: string) {
  return useQuery({
    queryKey: ['people', 'detail', id],
    queryFn: async () => {
      const person = await peopleRepo.getPerson(id);
      if (!person) throw new Error('Person not found');
      return person;
    },
    enabled: id.length > 0,
  });
}

export function usePersonMentions(id: string) {
  return useQuery({
    queryKey: ['people', 'mentions', id],
    queryFn: () => peopleRepo.listPersonMentions(id),
    enabled: id.length > 0,
  });
}

// Always resolves to the saved Person (callers chain mentions onto it).
export function useCreatePerson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PersonInput): Promise<Person> => peopleRepo.savePerson(undefined, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['people'] }),
  });
}

export function useUpdatePerson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string } & PersonInput) => peopleRepo.savePerson(id, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['people'] }),
  });
}

export function useDeletePerson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => peopleRepo.deletePerson(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['people'] }),
  });
}

export function useCreateMention() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      personId,
      entryType,
      entryId,
    }: {
      personId: string;
      entryType: MentionEntryType;
      entryId: string;
    }): Promise<void> => peopleRepo.createMention(personId, entryType, entryId),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['people', 'mentions', variables.personId] });
    },
  });
}

// "@Name" mentions typed in a note, dream or event (Story 11.3): remembers
// who was picked, then after the entry is saved creates a Mention for each
// person still named in the text (one typed then deleted is skipped).
// Fire-and-forget: a Mention failing must not make the saved entry look
// failed.
export function useMentionTracking(entryType: MentionEntryType) {
  const picked = useRef(new Map<string, Person>());
  const createMention = useCreateMention();
  return {
    onMention: (person: Person) => {
      picked.current.set(person.id, person);
    },
    reset: () => {
      picked.current = new Map();
    },
    createMentionsFor: (entryId: string, text: string) => {
      const personIds = [...picked.current.values()]
        .filter((person) => text.includes(`@${person.name}`))
        .map((person) => person.id);
      if (personIds.length === 0) return;
      void Promise.allSettled(
        personIds.map((personId) => createMention.mutateAsync({ personId, entryType, entryId })),
      ).then((results) => {
        for (const result of results) {
          if (result.status === 'rejected') console.error('Mention creation failed', result.reason);
        }
      });
    },
  };
}
