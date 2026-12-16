import { Q } from '@nozbe/watermelondb';
import type {
  Card,
  CardContext,
  CardKind,
  Fact,
  ItemOrigin,
  Place,
  SaveCardRequest,
  SavePlaceRequest,
  SaveTaskRequest,
  Task,
  TaskOrigin,
} from '@nexus/types';
import { database } from './database';
import { newId } from './id';
import { runSync } from './sync-executor';
import type { TaskModel } from './models/TaskModel';
import type { PlaceModel } from './models/PlaceModel';
import type { FactModel } from './models/FactModel';
import type { CardModel } from './models/CardModel';

// Story 26.3: the Mémoire (tasks, places, facts, cards) lives on the phone;
// local-sync.ts sends the changes and brings the server's back (what the AI
// sorted out of a dictation). Lists keep the API's order.

const alive = Q.where('deleted', Q.notEq(true));

function touch(record: { syncKey: string | null; pendingSync: boolean; updatedAt: Date }): void {
  record.syncKey = newId();
  record.pendingSync = true;
  record.updatedAt = new Date();
}

async function write(action: () => Promise<unknown>): Promise<void> {
  await database.write(async () => {
    await action();
  });
  void runSync();
}

async function findAlive<T extends { deleted: boolean }>(table: string, id: string): Promise<T> {
  const record = await database.get(table).find(id);
  if ((record as unknown as T).deleted) throw new Error(`${table} ${id} was deleted`);
  return record as unknown as T;
}

// ---------------------------------------------------------------- tasks

export function toApiTask(task: TaskModel): Task {
  return {
    id: task.id,
    title: task.title,
    dueDate: task.dueDate,
    dueTime: task.dueTime,
    done: task.doneAt !== null,
    doneAt: task.doneAt ? task.doneAt.toISOString() : null,
    origin: task.origin as TaskOrigin,
    sourceNoteId: task.sourceNoteId,
    battleId: task.battleId,
    position: task.position ?? null,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

// Mel, 2026-10-10 — the evening examen's plan: never in the calendar, the
// lists, the widgets or the reminders; only the examen shows it.
const PLAN_ORIGINS = ['plan', 'missed'];

// Open: by due day (none last), then time (none first), then newest; done:
// latest done first — as task-service.ts::list. The examen's plan apart.
export async function listTasks(status: 'open' | 'done'): Promise<Task[]> {
  const rows = await database
    .get<TaskModel>('tasks')
    .query(
      alive,
      Q.where('done_at', status === 'open' ? null : Q.notEq(null)),
      Q.where('origin', Q.notIn(PLAN_ORIGINS)),
    )
    .fetch();
  const tasks = rows.map(toApiTask);
  if (status === 'done') return tasks.sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''));
  return tasks.sort(
    (a, b) =>
      (a.dueDate === null ? 1 : 0) - (b.dueDate === null ? 1 : 0) ||
      (a.dueDate ?? '').localeCompare(b.dueDate ?? '') ||
      (a.dueTime === null ? 0 : 1) - (b.dueTime === null ? 0 : 1) ||
      (a.dueTime ?? '').localeCompare(b.dueTime ?? '') ||
      b.createdAt.localeCompare(a.createdAt),
  );
}

// The examen's plan lines of these days (done, missed or still to say).
export async function listPlanTasks(from: string, to: string): Promise<Task[]> {
  const rows = await database
    .get<TaskModel>('tasks')
    .query(
      alive,
      Q.where('origin', Q.oneOf(PLAN_ORIGINS)),
      Q.where('due_date', Q.gte(from)),
      Q.where('due_date', Q.lte(to)),
    )
    .fetch();
  return rows.map(toApiTask).sort((a, b) => (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99'));
}

// The next examen says how a plan line went: done, not done ('missed', kept
// for the days to come), or not done and planned again for the next day.
export async function settlePlanTask(id: string, outcome: 'done' | 'missed' | 'again', nextDay: string): Promise<void> {
  await write(async () => {
    const task = await findAlive<TaskModel>('tasks', id);
    await task.update((r) => {
      if (outcome === 'done') r.doneAt = r.doneAt ?? new Date();
      else r.origin = 'missed';
      touch(r);
    });
    if (outcome !== 'again') return;
    await database.get<TaskModel>('tasks').create((again) => {
      again._raw.id = newId();
      again.title = task.title;
      again.dueDate = nextDay;
      again.dueTime = null;
      again.doneAt = null;
      again.battleId = task.battleId;
      again.origin = 'plan';
      again.sourceNoteId = task.sourceNoteId;
      again.deleted = false;
      touch(again);
    });
  });
}

// Mel, 2026-11-14 — the plan is made in the morning (app/plan.tsx): a line of
// the day's plan, like those the evening's note used to give — out of the
// lists and the reminders, ticked at the evening.
export async function createPlanTask(title: string, date: string, time: string | null = null): Promise<string> {
  const id = newId();
  await write(async () => {
    await database.get<TaskModel>('tasks').create((task) => {
      task._raw.id = id;
      task.title = title.trim();
      task.dueDate = date;
      task.dueTime = time;
      task.doneAt = null;
      task.battleId = null;
      task.origin = 'plan';
      task.sourceNoteId = null;
      task.deleted = false;
      touch(task);
    });
  });
  return id;
}

const planMadeKey = (date: string) => `plan.made.${date}`;

// « C'est parti » pressed, even on a day without a line: no morning reminder.
export async function markPlanMade(date: string): Promise<void> {
  await database.localStorage.set(planMadeKey(date), '1').catch(() => undefined);
}

// The day's plan made: confirmed that morning, or a plan line for it already.
export async function hasPlanFor(date: string): Promise<boolean> {
  const made = await database.localStorage.get<string>(planMadeKey(date)).catch(() => null);
  if (made) return true;
  return (await listPlanTasks(date, date).catch(() => [] as Task[])).length > 0;
}

// Absent fields are left as they are; checking off keeps the first doneAt.
export async function saveTask(id: string | undefined, input: SaveTaskRequest): Promise<string> {
  const taskId = id ?? newId();
  await write(async () => {
    const fill = (task: TaskModel): void => {
      task.title = input.title.trim();
      if (input.dueDate !== undefined) task.dueDate = input.dueDate;
      if (input.dueTime !== undefined) task.dueTime = input.dueTime;
      if (!task.dueDate) task.dueTime = null;
      if (input.done !== undefined) task.doneAt = input.done ? (task.doneAt ?? new Date()) : null;
      if (input.battleId !== undefined) task.battleId = input.battleId;
      if (input.position !== undefined) task.position = input.position;
      touch(task);
    };
    if (id) {
      const task = await findAlive<TaskModel>('tasks', id);
      await task.update(fill);
      return;
    }
    await database.get<TaskModel>('tasks').create((task) => {
      task._raw.id = taskId;
      task.dueDate = null;
      task.dueTime = null;
      task.doneAt = null;
      task.battleId = null;
      task.position = null;
      task.origin = 'user';
      task.sourceNoteId = null;
      task.deleted = false;
      fill(task);
    });
  });
  return taskId;
}

export async function deleteTask(id: string): Promise<void> {
  await write(async () => {
    const task = await findAlive<TaskModel>('tasks', id);
    await task.update((r) => {
      r.deleted = true;
      touch(r);
    });
  });
}

// ---------------------------------------------------------------- places

function toApiPlace(place: PlaceModel, factCount: number): Place {
  return {
    id: place.id,
    name: place.name,
    address: place.address,
    note: place.note,
    factCount,
    origin: place.origin as ItemOrigin,
    sourceNoteId: place.sourceNoteId,
    createdAt: place.createdAt.toISOString(),
    updatedAt: place.updatedAt.toISOString(),
  };
}

async function factCounts(): Promise<Map<string, number>> {
  const facts = await database
    .get<FactModel>('facts')
    .query(alive, Q.where('place_id', Q.notEq(null)))
    .fetch();
  const counts = new Map<string, number>();
  for (const fact of facts) counts.set(fact.placeId!, (counts.get(fact.placeId!) ?? 0) + 1);
  return counts;
}

export async function listPlaces(): Promise<Place[]> {
  const [rows, counts] = await Promise.all([database.get<PlaceModel>('places').query(alive).fetch(), factCounts()]);
  return rows
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
    .map((place) => toApiPlace(place, counts.get(place.id) ?? 0));
}

export async function getPlace(id: string): Promise<Place | null> {
  const [place] = await database.get<PlaceModel>('places').query(Q.where('id', id), alive).fetch();
  return place ? toApiPlace(place, (await factCounts()).get(id) ?? 0) : null;
}

const optional = (value: string | null | undefined) => (value?.trim() ? value.trim() : null);

export async function savePlace(id: string | undefined, input: SavePlaceRequest): Promise<string> {
  const placeId = id ?? newId();
  await write(async () => {
    const fill = (place: PlaceModel): void => {
      place.name = input.name.trim();
      place.address = optional(input.address);
      place.note = optional(input.note);
      touch(place);
    };
    if (id) {
      await (await findAlive<PlaceModel>('places', id)).update(fill);
      return;
    }
    await database.get<PlaceModel>('places').create((place) => {
      place._raw.id = placeId;
      place.origin = 'user';
      place.sourceNoteId = null;
      place.deleted = false;
      fill(place);
    });
  });
  return placeId;
}

// Its facts go with it, as on the server (they are sent before it: children
// first on the way up).
export async function deletePlace(id: string): Promise<void> {
  await write(async () => {
    const place = await findAlive<PlaceModel>('places', id);
    const facts = await database.get<FactModel>('facts').query(Q.where('place_id', id), alive).fetch();
    for (const fact of facts) {
      await fact.update((r) => {
        r.deleted = true;
        touch(r);
      });
    }
    await place.update((r) => {
      r.deleted = true;
      touch(r);
    });
  });
}

// ---------------------------------------------------------------- facts

export type FactSubject = { personId: string } | { placeId: string };

function toApiFact(fact: FactModel): Fact {
  return {
    id: fact.id,
    personId: fact.personId,
    placeId: fact.placeId,
    text: fact.text,
    origin: fact.origin as ItemOrigin,
    sourceNoteId: fact.sourceNoteId,
    createdAt: fact.createdAt.toISOString(),
    updatedAt: fact.updatedAt.toISOString(),
  };
}

export async function listFacts(subject: FactSubject): Promise<Fact[]> {
  const where = 'personId' in subject ? Q.where('person_id', subject.personId) : Q.where('place_id', subject.placeId);
  const rows = await database.get<FactModel>('facts').query(where, alive, Q.sortBy('created_at', Q.desc)).fetch();
  return rows.map(toApiFact);
}

export async function addFact(input: { personId?: string; placeId?: string; text: string }): Promise<void> {
  await write(() =>
    database.get<FactModel>('facts').create((fact) => {
      fact._raw.id = newId();
      fact.personId = input.personId ?? null;
      fact.placeId = input.personId ? null : (input.placeId ?? null);
      fact.text = input.text.trim();
      fact.origin = 'user';
      fact.sourceNoteId = null;
      fact.deleted = false;
      touch(fact);
    }),
  );
}

export async function deleteFact(id: string): Promise<void> {
  await write(async () => {
    const fact = await findAlive<FactModel>('facts', id);
    await fact.update((r) => {
      r.deleted = true;
      touch(r);
    });
  });
}

// ---------------------------------------------------------------- cards

export type CardFilter = {
  kind?: 'notion' | 'stumble';
  context?: 'school' | 'work';
  habitId?: string;
  personId?: string;
};

export function toApiCard(card: CardModel): Card {
  return {
    id: card.id,
    kind: card.kind as CardKind,
    title: card.title,
    body: card.body,
    problem: card.problem,
    fix: card.fix,
    project: card.project,
    context: card.context as CardContext | null,
    origin: card.origin as ItemOrigin,
    sourceNoteId: card.sourceNoteId,
    habitId: card.habitId,
    source: card.source,
    personId: card.personId,
    createdAt: card.createdAt.toISOString(),
    updatedAt: card.updatedAt.toISOString(),
  };
}

export async function listCards(filter: CardFilter): Promise<Card[]> {
  const clauses = [
    alive,
    ...(filter.kind ? [Q.where('kind', filter.kind)] : []),
    ...(filter.context ? [Q.where('context', filter.context)] : []),
    ...(filter.habitId ? [Q.where('habit_id', filter.habitId)] : []),
    ...(filter.personId ? [Q.where('person_id', filter.personId)] : []),
    Q.sortBy('created_at', Q.desc),
  ];
  return (
    await database
      .get<CardModel>('cards')
      .query(...clauses)
      .fetch()
  ).map(toApiCard);
}

export async function getCard(id: string): Promise<Card | null> {
  const [card] = await database.get<CardModel>('cards').query(Q.where('id', id), alive).fetch();
  return card ? toApiCard(card) : null;
}

export async function saveCard(id: string | undefined, input: SaveCardRequest): Promise<string> {
  const cardId = id ?? newId();
  await write(async () => {
    const fill = (card: CardModel): void => {
      card.kind = input.kind;
      card.title = input.title.trim();
      card.body = input.body.trim();
      card.problem = optional(input.problem);
      card.fix = optional(input.fix);
      card.project = optional(input.project);
      card.context = input.context ?? null;
      if (input.source !== undefined) card.source = optional(input.source);
      touch(card);
    };
    if (id) {
      await (await findAlive<CardModel>('cards', id)).update(fill);
      return;
    }
    await database.get<CardModel>('cards').create((card) => {
      card._raw.id = cardId;
      card.origin = 'user';
      card.sourceNoteId = null;
      card.habitId = null;
      card.personId = null;
      card.source = null;
      card.deleted = false;
      fill(card);
    });
  });
  return cardId;
}

export async function deleteCard(id: string): Promise<void> {
  await write(async () => {
    const card = await findAlive<CardModel>('cards', id);
    await card.update((r) => {
      r.deleted = true;
      touch(r);
    });
  });
}
