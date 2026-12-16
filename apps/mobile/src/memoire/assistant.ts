import type { Person, Task } from '@nexus/types';
import { deleteTask, listPlaces, listTasks, saveTask } from '../offline/memoire-repo';
import { deletePerson, listPeople, savePerson, type PersonInput } from '../offline/people-repo';
import { copyRows } from '../offline/restore';
import {
  BIRTHDAY,
  changed,
  changeOp,
  createOp,
  DAY,
  deleteOp,
  list,
  oneLine,
  short,
  STRING,
  text,
  TIME,
  when,
  type AssistantItem,
  type AssistantProvider,
  type Op,
} from '../assistant/kit';
import { L } from '../i18n';

// Mel, 2026-11-04 — Mémoire for the assistant: the open tasks (done,
// reopened, moved), reminders, people, and the places it can name.

function taskItem(task: Task): AssistantItem {
  const label = L().assistant.item.task(task.title);
  return {
    label,
    change: (change): Op | null => {
      const action = text(change.action, 10);
      const before = { title: task.title, dueDate: task.dueDate, dueTime: task.dueTime, done: task.done };
      const back = () => saveTask(task.id, before);
      if (action === 'delete') {
        return deleteOp(
          label,
          () => copyRows('tasks', [task.id]),
          () => deleteTask(task.id),
        );
      }
      if (action === 'done' || action === 'reopen') {
        const done = action === 'done';
        return {
          label: done ? L().assistant.op.finish(label) : L().assistant.op.reopen(label),
          destructive: false,
          run: async () => {
            await saveTask(task.id, { title: task.title, done });
            return {
              label: done ? L().assistant.op.finished(label) : L().assistant.op.reopened(label),
              undo: () => back().then(() => undefined),
            };
          },
        };
      }
      const title = text(change.title, 200) || task.title;
      const dueDate = changed(change.date, DAY);
      const dueTime = changed(change.dueTime, TIME);
      if (title === task.title && dueDate === undefined && dueTime === undefined) return null;
      const next = {
        title,
        ...(dueDate !== undefined && { dueDate }),
        ...(dueTime !== undefined && { dueTime }),
      };
      const newDate = dueDate === undefined ? task.dueDate : dueDate;
      const newTime = dueTime === undefined ? task.dueTime : dueTime;
      return changeOp(
        label,
        () => saveTask(task.id, next),
        L().assistant.made.taskChanged(title, newDate ? when(newDate, newTime) : null),
        back,
      );
    },
  };
}

function personItem(person: Person): AssistantItem {
  const label = L().assistant.item.person(person.name);
  return {
    label,
    change: (change) => {
      const action = text(change.action, 10);
      if (action === 'delete') {
        // Its facts and mentions go with it, and come back with it.
        return deleteOp(
          label,
          async () => [
            ...(await copyRows('people', [person.id])),
            ...(await copyRows('facts', [person.id], 'person_id')),
            ...(await copyRows('mentions', [person.id], 'person_id')),
          ],
          () => deletePerson(person.id),
        );
      }
      if (action !== 'update') return null;
      const before: PersonInput = {
        name: person.name,
        photoUrl: person.photoUrl ?? undefined,
        relationType: person.relationType ?? undefined,
        note: person.note ?? undefined,
        links: person.links,
        birthday: person.birthday ?? null,
      };
      const name = text(change.name, 100) || person.name;
      const note = text(change.note, 2_000);
      const birthday = changed(change.birthday, BIRTHDAY);
      if (name === person.name && !note && birthday === undefined) return null;
      const next: PersonInput = {
        ...before,
        name,
        ...(note && { note }),
        ...(birthday !== undefined && { birthday }),
      };
      return changeOp(
        label,
        () => savePerson(person.id, next),
        L().assistant.made.personChanged(name),
        () => savePerson(person.id, before),
      );
    },
  };
}

export const memoireAssistant: AssistantProvider = {
  feature: 'memoire',
  schema: {
    tasks: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { title: STRING, dueDate: STRING, dueTime: STRING },
        required: ['title', 'dueDate', 'dueTime'],
      },
    },
    people: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { name: STRING, birthday: STRING, note: STRING },
        required: ['name', 'birthday', 'note'],
      },
    },
  },
  changeFields: { title: STRING, dueTime: STRING, name: STRING, note: STRING, birthday: STRING },
  read: async ({ ref }) => {
    const [tasks, people, places] = await Promise.all([
      listTasks('open').catch(() => [] as Task[]),
      listPeople().catch(() => [] as Person[]),
      listPlaces().catch(() => []),
    ]);
    const lines = [
      '\nTâches ouvertes (ref | échéance | heure | titre) :',
      tasks
        .slice(0, 40)
        .map((task) => `${ref('T', taskItem(task))} | ${task.dueDate ?? '—'} | ${task.dueTime ?? '—'} | ${task.title}`)
        .join('\n') || '(aucune)',
      '\nPersonnes (ref | nom | anniversaire | relation | note) :',
      people
        .slice(0, 80)
        .map(
          (person) =>
            `${ref('P', personItem(person))} | ${person.name} | ${person.birthday ?? '—'} | ${person.relationType ?? '—'} | ${short(oneLine(person.note ?? ''), 120) || '—'}`,
        )
        .join('\n') || '(aucune)',
    ];
    if (places.length > 0) {
      lines.push(
        '\nLieux (lecture seule) :',
        places
          .slice(0, 40)
          .map((place) => `- ${place.name}${place.address ? ` (${place.address})` : ''}`)
          .join('\n'),
      );
    }
    return { lines };
  },
  creates: () => [
    '- tasks : une tâche ou un rappel. title court ; dueDate "AAAA-MM-JJ" ou "" ; dueTime "HH:MM" ou "" (une heure donnée = un rappel à cette heure).',
    '- people : une nouvelle personne (name ; birthday "MM-JJ" ou "" ; note ou "").',
  ],
  changes: 'title, date, dueTime pour une tâche ; name, note, birthday pour une personne',
  actions: '"done" ou "reopen" (une tâche)',
  build: (answer, { skip }) => [
    ...list(answer.tasks).flatMap((task) => {
      const title = text(task.title, 200);
      const dueDate = DAY.test(text(task.dueDate, 10)) ? text(task.dueDate, 10) : null;
      const dueTime = dueDate && TIME.test(text(task.dueTime, 5)) ? text(task.dueTime, 5) : null;
      if (!title) {
        skip();
        return [];
      }
      const label = L().assistant.made.task(title, dueDate ? when(dueDate, dueTime) : null, !!dueTime);
      return [
        createOp(label, async () => {
          const id = await saveTask(undefined, { title, dueDate, dueTime });
          return () => deleteTask(id);
        }),
      ];
    }),
    ...list(answer.people).flatMap((person) => {
      const name = text(person.name, 100);
      if (!name) {
        skip();
        return [];
      }
      const birthday = BIRTHDAY.test(text(person.birthday, 5)) ? text(person.birthday, 5) : null;
      const note = text(person.note, 2_000) || undefined;
      return [
        createOp(L().assistant.made.person(name), async () => {
          const created = await savePerson(undefined, { name, note, links: [], birthday });
          return () => deletePerson(created.id);
        }),
      ];
    }),
  ],
};
