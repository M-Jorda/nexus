import type { Event } from '@nexus/types';
import { createEvent, deleteEvent, listEventsBetween, updateEvent } from '../offline/events-repo';
import { copyRows } from '../offline/restore';
import {
  addDays,
  changed,
  changeOp,
  createOp,
  dayName,
  DAY,
  deleteOp,
  list,
  STRING,
  text,
  TIME,
  when,
  type AssistantItem,
  type AssistantProvider,
} from '../assistant/kit';
import { L } from '../i18n';

// Mel, 2026-11-04 — Calendrier for the assistant: the next 14 days, and an
// event to add, move or delete.

const AGENDA_DAYS = 14;

function eventItem(event: Event): AssistantItem {
  const label = L().assistant.item.event(event.title, dayName(event.date));
  return {
    label,
    change: (change) => {
      const action = text(change.action, 10);
      if (action === 'delete') {
        return deleteOp(
          label,
          () => copyRows('events', [event.id]),
          () => deleteEvent(event.id),
        );
      }
      if (action !== 'update') return null;
      const before = {
        title: event.title,
        date: event.date,
        startTime: event.startTime,
        endTime: event.endTime,
        allDay: event.allDay,
      };
      const title = text(change.title, 200) || event.title;
      const date = changed(change.date, DAY) ?? event.date;
      const startTime = changed(change.startTime, TIME);
      const endTime = changed(change.endTime, TIME);
      const start = startTime === undefined ? event.startTime : startTime;
      const end = endTime === undefined ? event.endTime : endTime;
      if (title === event.title && date === event.date && start === event.startTime && end === event.endTime) {
        return null;
      }
      return changeOp(
        label,
        () =>
          updateEvent(event.id, {
            title,
            date,
            startTime: start,
            endTime: start && end && end > start ? end : null,
            allDay: !start,
          }),
        L().assistant.made.eventChanged(title, when(date, start)),
        () => updateEvent(event.id, before),
      );
    },
  };
}

export const eventsAssistant: AssistantProvider = {
  feature: 'calendrier',
  schema: {
    events: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { title: STRING, date: STRING, startTime: STRING, endTime: STRING },
        required: ['title', 'date', 'startTime', 'endTime'],
      },
    },
  },
  changeFields: { title: STRING, startTime: STRING, endTime: STRING },
  read: async ({ today, ref }) => {
    const events = await listEventsBetween(today, addDays(today, AGENDA_DAYS)).catch(() => [] as Event[]);
    return {
      lines: [
        `Agenda des ${AGENDA_DAYS} prochains jours (ref | date | heure | titre) :`,
        events
          .slice(0, 60)
          .map((event) => `${ref('E', eventItem(event))} | ${event.date} | ${event.startTime ?? '—'} | ${event.title}`)
          .join('\n') || '(rien)',
      ],
    };
  },
  creates: () => [
    '- events : un événement au calendrier (title, date "AAAA-MM-JJ", startTime et endTime "HH:MM" ou "").',
  ],
  changes: 'title, date, startTime, endTime pour un événement',
  build: (answer, { skip }) =>
    list(answer.events).flatMap((event) => {
      const title = text(event.title, 200);
      const date = text(event.date, 10);
      if (!title || !DAY.test(date)) {
        skip();
        return [];
      }
      const startTime = TIME.test(text(event.startTime, 5)) ? text(event.startTime, 5) : null;
      const end = TIME.test(text(event.endTime, 5)) ? text(event.endTime, 5) : null;
      const endTime = startTime && end && end > startTime ? end : null;
      return [
        createOp(L().assistant.made.event(title, when(date, startTime)), async () => {
          const created = await createEvent({ title, date, startTime, endTime, allDay: !startTime });
          return () => deleteEvent(created.id);
        }),
      ];
    }),
};
