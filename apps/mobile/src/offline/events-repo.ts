import { Q } from '@nozbe/watermelondb';
import {
  expandOccurrences,
  normalizePlace,
  type CreateEventRequest,
  type Event,
  type UpdateEventRequest,
} from '@nexus/types';
import { database } from './database';
import { newId } from './id';
import { runSync } from './sync-executor';
import type { EventModel } from './models/EventModel';

// Story 26.6: calendar events (and their rules) live on the phone;
// local-sync.ts sends them. The calendar widget reads this table too.

export const aliveEvent = Q.where('deleted', Q.notEq(true));

function touch(record: EventModel): void {
  record.syncKey = newId();
  record.pendingSync = true;
  record.updatedAt = new Date();
}

export function toApiEvent(record: EventModel): Event {
  return {
    id: record.id,
    userId: '',
    title: record.title,
    date: record.eventDate,
    startTime: record.startTime,
    endTime: record.endTime,
    description: record.description,
    allDay: record.allDay,
    createdAt: record.createdAt.toISOString(),
    updatedAt: (record.updatedAt?.getTime() ? record.updatedAt : record.createdAt).toISOString(),
    kind: record.kind,
    endDate: record.endDate,
    recurrence: record.recurrence,
    recurrenceDays: record.recurrenceDays ?? [],
    recurrenceUntil: record.recurrenceUntil,
    priority: record.priority,
    autoRule: record.autoRule,
    remindDaysBefore: record.remindDaysBefore,
    categoryId: record.categoryId,
    place: record.place ?? null,
  };
}

// Events starting in [from, to].
export async function listEventsBetween(from: string, to: string): Promise<Event[]> {
  const rows = await database
    .get<EventModel>('events')
    .query(Q.where('date', Q.gte(from)), Q.where('date', Q.lte(to)), aliveEvent)
    .fetch();
  return rows.map(toApiEvent).sort((a, b) => a.date.localeCompare(b.date));
}

// Every rule starting by `to` (a recurring one can't be filtered by date:
// the screen's expansion keeps what shows).
export async function listRulesUntil(to: string): Promise<Event[]> {
  const rows = await database
    .get<EventModel>('events')
    .query(Q.where('date', Q.lte(to)), aliveEvent)
    .fetch();
  return rows.map(toApiEvent);
}

// Mel, 2026-10-21 — each day an event falls on in [from, to], a recurring
// one expanded as the calendar does (the planned sessions are weekly rules
// started weeks ago: listEventsBetween never saw them).
export async function listOccurrencesBetween(from: string, to: string): Promise<Array<{ event: Event; date: string }>> {
  const rules = await listRulesUntil(to);
  return expandOccurrences(
    rules.map((event) => ({ ...event, color: null })),
    from,
    to,
  ).map(({ rule: { color: _color, ...event }, start }) => ({ event, date: start }));
}

// The fields given, as PATCH /events does; no time → the whole day, a
// workout checked by its rule (event-service.ts's defaults).
function fillEvent(event: EventModel, input: UpdateEventRequest, creating: boolean): void {
  if (input.title !== undefined) event.title = input.title;
  if (input.date !== undefined) event.eventDate = input.date;
  if (input.startTime !== undefined) event.startTime = input.startTime;
  if (input.endTime !== undefined) event.endTime = input.endTime;
  if (input.description !== undefined) event.description = input.description;
  if (input.allDay !== undefined) event.allDay = input.allDay;
  else if (creating) event.allDay = !input.startTime;
  if (input.kind !== undefined) event.kindRaw = input.kind;
  if (input.endDate !== undefined) event.endDate = input.endDate;
  if (input.recurrence !== undefined) event.recurrence = input.recurrence;
  if (input.recurrenceDays !== undefined) event.recurrenceDays = input.recurrenceDays;
  if (input.recurrenceUntil !== undefined) event.recurrenceUntil = input.recurrenceUntil;
  if (input.priority !== undefined) event.priorityRaw = input.priority;
  if (input.autoRule !== undefined) event.autoRule = input.autoRule;
  else if (creating && input.kind === 'workout') event.autoRule = 'workout';
  if (input.remindDaysBefore !== undefined) event.remindDaysBefore = input.remindDaysBefore;
  if (input.categoryId !== undefined) event.categoryId = input.categoryId;
  if (input.place !== undefined) event.place = normalizePlace(input.place);
}

export async function createEvent(input: CreateEventRequest): Promise<Event> {
  let record!: EventModel;
  await database.write(async () => {
    record = await database.get<EventModel>('events').create((event) => {
      event._raw.id = newId();
      event.startTime = null;
      event.endTime = null;
      event.description = null;
      event.kindRaw = 'event';
      event.endDate = null;
      event.recurrence = null;
      event.recurrenceDays = [];
      event.recurrenceUntil = null;
      event.priorityRaw = 0;
      event.autoRule = null;
      event.remindDaysBefore = null;
      event.categoryId = null;
      event.place = null;
      event.deleted = false;
      fillEvent(event, input, true);
      touch(event);
    });
  });
  void runSync();
  return toApiEvent(record);
}

export async function updateEvent(id: string, input: UpdateEventRequest): Promise<Event> {
  let record!: EventModel;
  await database.write(async () => {
    record = await database.get<EventModel>('events').find(id);
    await record.update((event) => {
      fillEvent(event, input, false);
      touch(event);
    });
  });
  void runSync();
  return toApiEvent(record);
}

export async function deleteEvent(id: string): Promise<void> {
  await database.write(async () => {
    const record = await database.get<EventModel>('events').find(id);
    await record.update((event) => {
      event.deleted = true;
      touch(event);
    });
  });
  void runSync();
}
