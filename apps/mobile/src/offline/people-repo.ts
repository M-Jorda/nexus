import { Q } from '@nozbe/watermelondb';
import type { MentionEntryType, MentionWithEntry, Person, PersonLink } from '@nexus/types';
import { database } from './database';
import { newId } from './id';
import { runSync } from './sync-executor';
import type { PersonModel } from './models/PersonModel';
import type { MentionModel } from './models/MentionModel';
import type { FactModel } from './models/FactModel';
import type { NoteModel } from './models/NoteModel';
import type { DreamModel } from './models/DreamModel';
import type { EventModel } from './models/EventModel';
import { L } from '../i18n';

// Story 26.6: people and their mentions live on the phone; local-sync.ts
// sends them and brings the server's back (what the AI found in a dictation).

export interface PersonInput {
  name: string;
  photoUrl?: string | undefined;
  relationType?: string | undefined;
  note?: string | undefined;
  links: PersonLink[];
  // "MM-DD"; absent = unchanged on update, null = cleared.
  birthday?: string | null;
}

const alive = Q.where('deleted', Q.notEq(true));

function touch(record: { syncKey: string | null; pendingSync: boolean; updatedAt: Date }): void {
  record.syncKey = newId();
  record.pendingSync = true;
  record.updatedAt = new Date();
}

export function toApiPerson(record: PersonModel): Person {
  return {
    id: record.id,
    userId: '',
    name: record.name,
    photoUrl: record.photoUrl,
    relationType: record.relationType,
    note: record.note,
    links: record.links,
    birthday: record.birthday ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: (record.updatedAt?.getTime() ? record.updatedAt : record.createdAt).toISOString(),
  };
}

export async function listPeople(): Promise<Person[]> {
  const rows = await database.get<PersonModel>('people').query(alive).fetch();
  return rows.map(toApiPerson).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getPerson(id: string): Promise<Person | null> {
  const [row] = await database.get<PersonModel>('people').query(Q.where('id', id), alive).fetch();
  return row ? toApiPerson(row) : null;
}

const optional = (value: string | null | undefined) => (value?.trim() ? value.trim() : null);

export async function savePerson(id: string | undefined, input: PersonInput): Promise<Person> {
  let saved!: PersonModel;
  await database.write(async () => {
    const fill = (person: PersonModel): void => {
      person.name = input.name.trim();
      person.photoUrl = optional(input.photoUrl);
      person.relationType = optional(input.relationType);
      person.note = optional(input.note);
      person.links = input.links;
      // Absent = unchanged, null = cleared.
      if (input.birthday !== undefined) person.birthday = input.birthday;
      touch(person);
    };
    if (id) {
      saved = await database.get<PersonModel>('people').find(id);
      await saved.update(fill);
      return;
    }
    saved = await database.get<PersonModel>('people').create((person) => {
      person._raw.id = newId();
      person.birthday = null;
      person.deleted = false;
      fill(person);
    });
  });
  void runSync();
  return toApiPerson(saved);
}

// Its mentions and facts go with it (the server's cascade).
export async function deletePerson(id: string): Promise<void> {
  await database.write(async () => {
    const person = await database.get<PersonModel>('people').find(id);
    const [mentions, facts] = await Promise.all([
      database.get<MentionModel>('mentions').query(Q.where('person_id', id), alive).fetch(),
      database.get<FactModel>('facts').query(Q.where('person_id', id), alive).fetch(),
    ]);
    for (const row of [...mentions, ...facts]) {
      await row.update((r) => {
        r.deleted = true;
        touch(r);
      });
    }
    await person.update((r) => {
      r.deleted = true;
      touch(r);
    });
  });
  void runSync();
}

// mention-service.ts's preview: 80 code points (an emoji never cut), the
// entry's date; newest first.
const PREVIEW_LENGTH = 80;
function truncate(value: string): string {
  const codePoints = Array.from(value);
  return codePoints.length > PREVIEW_LENGTH ? `${codePoints.slice(0, PREVIEW_LENGTH).join('')}…` : value;
}
const entryLabel = (type: MentionEntryType): string => L().memoire.people.entries[type];

export async function listPersonMentions(personId: string): Promise<MentionWithEntry[]> {
  const mentions = await database
    .get<MentionModel>('mentions')
    .query(Q.where('person_id', personId), alive, Q.sortBy('created_at', Q.desc))
    .fetch();
  const ids = (type: MentionEntryType) => mentions.filter((m) => m.entryType === type).map((m) => m.entryId);
  const [notes, dreams, events] = await Promise.all([
    database
      .get<NoteModel>('notes')
      .query(Q.where('id', Q.oneOf(ids('note'))))
      .fetch(),
    database
      .get<DreamModel>('dreams')
      .query(Q.where('id', Q.oneOf(ids('dream'))))
      .fetch(),
    database
      .get<EventModel>('events')
      .query(Q.where('id', Q.oneOf(ids('event'))))
      .fetch(),
  ]);
  const previews = new Map<string, { preview: string; date: string | null }>();
  for (const note of notes)
    previews.set(note.id, { preview: truncate(note.content), date: note.createdAt.toISOString() });
  for (const dream of dreams) {
    previews.set(dream.id, { preview: truncate(dream.title ?? dream.narrative), date: dream.createdAt.toISOString() });
  }
  for (const event of events)
    previews.set(event.id, { preview: event.title, date: `${event.eventDate}T00:00:00.000Z` });
  return mentions.map((mention) => {
    const preview = previews.get(mention.entryId);
    return {
      id: mention.id,
      personId: mention.personId,
      userId: '',
      entryType: mention.entryType,
      entryId: mention.entryId,
      createdAt: mention.createdAt.toISOString(),
      entryPreview: preview?.preview ?? entryLabel(mention.entryType),
      entryDate: preview?.date ?? null,
    };
  });
}

// The same link twice is one mention (as on the server).
export async function createMention(personId: string, entryType: MentionEntryType, entryId: string): Promise<void> {
  await database.write(async () => {
    const collection = database.get<MentionModel>('mentions');
    const [existing] = await collection
      .query(Q.where('person_id', personId), Q.where('entry_type', entryType), Q.where('entry_id', entryId))
      .fetch();
    if (existing && !existing.deleted) return;
    if (existing) {
      await existing.update((r) => {
        r.deleted = false;
        touch(r);
      });
      return;
    }
    await collection.create((mention) => {
      mention._raw.id = newId();
      mention.personId = personId;
      mention.entryType = entryType;
      mention.entryId = entryId;
      mention.deleted = false;
      touch(mention);
    });
  });
  void runSync();
}
