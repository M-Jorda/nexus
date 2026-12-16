import * as FileSystem from 'expo-file-system/legacy';
import { Q } from '@nozbe/watermelondb';
import {
  SORT_MIN_CONTENT_LENGTH,
  SORT_RESPONSE_SCHEMA,
  buildSortPrompt,
  hasControlChars,
  matchByName,
  parseSortResult,
  projectIdOf,
  shortDueLabel,
  sortIdsList,
  sortInstruction,
  type SortIds,
  type SortResult,
} from '@nexus/types';
import { database } from '../offline/database';
import { newId } from '../offline/id';
import { aiRoute } from './ai-route';
import { geminiJson, geminiTranscribe } from './gemini-direct';
import { myFirstName } from '../lib/user-name';
import { searchLocalCiqual } from '../lib/ciqual-local';
import { getAudioExtension } from '../lib/audio-file';
import type { NoteModel } from '../offline/models/NoteModel';
import type { HabitModel } from '../offline/models/HabitModel';
import type { BattleModel } from '../offline/models/BattleModel';
import type { TaskModel } from '../offline/models/TaskModel';
import type { EventModel } from '../offline/models/EventModel';
import type { PersonModel } from '../offline/models/PersonModel';
import type { FactModel } from '../offline/models/FactModel';
import type { PlaceModel } from '../offline/models/PlaceModel';
import type { CardModel } from '../offline/models/CardModel';
import type { JobApplicationModel } from '../offline/models/JobApplicationModel';
import type { JobInterviewModel } from '../offline/models/JobInterviewModel';
import type { RecipeDraftModel } from '../offline/models/RecipeDraftModel';
import type { ExamenLogModel } from '../offline/models/ExamenLogModel';
import type { PracticeLearningModel } from '../offline/models/PracticeLearningModel';
import { L } from '../i18n';

// Mel, 2026-10-12 — « hors-ligne du serveur, Gemini peut tout faire, que
// rien ne soit en attente du PC »: a note the PC hasn't received is sorted
// here by Gemini, with the PC's own instructions and checks (@nexus/types
// note-sort.ts). What it gives — tasks, events, people, facts, places,
// cards, applications, recipe drafts — is written on the phone at once as
// provisional copies (their reminders ring, the lists show them), under ids
// chosen here. The note then carries its result and these ids to the PC
// (local-sync.ts), which files them with its own code under the same ids
// (sort-service.ts::applyPhoneSort) — no model asked twice — and the next
// pull makes the copies the PC's rows. Until the note has gone, the pull
// keeps them (sortProtectedIds).

const MAX_AGE_MS = 60 * 86_400_000;

const AUDIO_MIME: Record<string, string> = {
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.aac': 'audio/aac',
  '.wav': 'audio/wav',
};

// Notes being sorted right now: not sent meanwhile (local-sync.ts), or the
// PC, back in the middle, would sort them too.
const sortingNow = new Set<string>();

export function isSortingHere(noteId: string): boolean {
  return sortingNow.has(noteId);
}

const alive = Q.where('deleted', Q.notEq(true));

function addDays(key: string, days: number): string {
  const day = new Date(`${key}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

// The rows this phone may write as provisional copies: not sent (the PC
// will file the same ones), an empty sync key like a row from the PC.
function provisional(row: { pendingSync: boolean; syncKey: string | null; updatedAt: Date; deleted: boolean | null }) {
  row.pendingSync = false;
  row.syncKey = '';
  row.deleted = false;
  row.updatedAt = new Date();
}

// Away from the PC with a network, a dictation still in audio is
// transcribed by Gemini first, then sorted like a typed note.
async function transcribeWaiting(note: NoteModel): Promise<boolean> {
  if (!note.pendingTranscription || !note.audioPath) return !note.pendingTranscription;
  const mimeType = AUDIO_MIME[getAudioExtension(note.audioPath).toLowerCase()];
  if (!mimeType) return false;
  const base64 = await FileSystem.readAsStringAsync(note.audioPath, { encoding: FileSystem.EncodingType.Base64 });
  const text = (await geminiTranscribe({ base64, mimeType })).trim();
  if (!text) return false;
  const audio = note.audioPath;
  await database.write(async () => {
    await note.update((n) => {
      n.content = text;
      n.pendingTranscription = false;
      n.audioPath = null;
      n.syncKey = newId();
      n.pendingSync = true;
      n.updatedAt = new Date();
    });
  });
  await FileSystem.deleteAsync(audio, { idempotent: true }).catch(() => undefined);
  return true;
}

// One note, if it's for the phone to sort now. Resolves to true when sorted.
export async function sortHere(noteId: string): Promise<boolean> {
  if (sortingNow.has(noteId) || (await aiRoute()) !== 'gemini') return false;
  sortingNow.add(noteId);
  try {
    const [note] = await database.get<NoteModel>('notes').query(Q.where('id', noteId), alive).fetch();
    if (!note || note.sortedAt || note.phoneSort || !note.pendingSync) return false;
    if (Date.now() - note.createdAt.getTime() > MAX_AGE_MS) return false;
    if (!(await transcribeWaiting(note))) return false;
    if (note.content.trim().length < SORT_MIN_CONTENT_LENGTH) {
      await database.write(async () => {
        await note.update((n) => {
          n.sortedAt = new Date();
        });
      });
      return true;
    }
    const [socles, projects, name] = await Promise.all([
      database
        .get<HabitModel>('habits')
        .query(alive, Q.where('socle', true), Q.where('archived', Q.notEq(true)))
        .fetch(),
      database
        .get<BattleModel>('battles')
        .query(alive, Q.where('status', 'active'), Q.sortBy('deadline', Q.asc))
        .fetch(),
      myFirstName(),
    ]);
    const prompt = buildSortPrompt(
      note.content,
      note.createdAt,
      socles.map((habit) => habit.name),
      projects.map((project) => project.title),
      name,
    );
    let raw = await geminiJson(prompt, sortInstruction(name), SORT_RESPONSE_SCHEMA);
    // A corrupted character is a sampling glitch: asked once more (as the PC does).
    if (hasControlChars(raw)) {
      const retry = await geminiJson(prompt, sortInstruction(name), SORT_RESPONSE_SCHEMA);
      if (!hasControlChars(retry)) raw = retry;
    }
    const result = parseSortResult(raw, note.createdAt);
    await fileHere(note, result, projects);
    return true;
  } catch (err) {
    // Gemini away, a quota: the note waits — the PC, or the next try here.
    console.warn(`sort-here: note ${noteId} not sorted`, err);
    return false;
  } finally {
    sortingNow.delete(noteId);
  }
}

// Every note the PC hasn't had yet, oldest first — on a write, on the
// phone's network coming back, on a sync that finds the PC away.
let running: Promise<void> | null = null;
export function sortPendingHere(): Promise<void> {
  running ??= (async () => {
    try {
      if ((await aiRoute()) !== 'gemini') return;
      const waiting = await database
        .get<NoteModel>('notes')
        .query(alive, Q.where('pending_sync', true), Q.where('sorted_at', null), Q.sortBy('created_at', Q.asc))
        .fetch();
      for (const note of waiting) {
        if (!note.phoneSort) await sortHere(note.id);
      }
    } finally {
      running = null;
    }
  })();
  return running;
}

// The ids the provisional copies of notes not yet sent carry: the pull
// keeps them (the PC doesn't have them yet).
export async function sortProtectedIds(): Promise<Set<string>> {
  const notes = await database
    .get<NoteModel>('notes')
    .query(Q.where('pending_sync', true), Q.where('sort_json', Q.notEq(null)))
    .fetch();
  return new Set(notes.flatMap((note) => (note.phoneSort ? sortIdsList(note.phoneSort.ids) : [])));
}

// The examen's plan, here: the next day's tasks of that evening's note are
// its plan — out of the lists and the reminders (as the PC's planFromExamen).
// Run when the note is sorted here and when the examen is recorded.
export async function planHere(noteId: string): Promise<void> {
  const [log] = await database.get<ExamenLogModel>('examen_logs').query(alive, Q.where('note_id', noteId)).fetch();
  if (!log) return;
  const tasks = await database
    .get<TaskModel>('tasks')
    .query(
      alive,
      Q.where('source_note_id', noteId),
      Q.where('origin', 'ai'),
      Q.where('battle_id', null),
      Q.where('due_date', addDays(log.date, 1)),
    )
    .fetch();
  if (tasks.length === 0) return;
  await database.write(async () => {
    for (const task of tasks) {
      await task.update((t) => {
        t.origin = 'plan';
      });
    }
  });
}

async function fileHere(note: NoteModel, result: SortResult, projects: BattleModel[]): Promise<void> {
  const ids: SortIds = {
    tasks: [],
    events: [],
    facts: [],
    people: {},
    places: {},
    placeFacts: [],
    cards: [],
    applications: [],
    interviews: [],
    notions: [],
    recipes: [],
  };
  const noteId = note.id;
  const [people, places, applications, socles, learning] = await Promise.all([
    database.get<PersonModel>('people').query(alive).fetch(),
    database.get<PlaceModel>('places').query(alive).fetch(),
    database.get<JobApplicationModel>('job_applications').query(alive).fetch(),
    database
      .get<HabitModel>('habits')
      .query(alive, Q.where('socle', true), Q.where('archived', Q.notEq(true)))
      .fetch(),
    database.get<PracticeLearningModel>('practice_learnings').query(alive, Q.where('note_id', noteId)).fetch(),
  ]);
  const known = people.map((person) => ({ id: person.id, name: person.name, model: person }));
  const knownPlaces = places.map((place) => ({ id: place.id, name: place.name }));
  const knownApplications = applications.map((a) => ({ id: a.id, name: a.company, model: a }));
  const projectRows = projects.map((project) => ({ id: project.id, title: project.title }));

  await database.write(async () => {
    for (const task of result.tasks) {
      const id = newId();
      ids.tasks!.push(id);
      const battleId = projectIdOf(projectRows, task.battle);
      await database.get<TaskModel>('tasks').create((t) => {
        t._raw.id = id;
        t.title = task.title;
        t.dueDate = task.dueDate;
        t.dueTime = task.dueTime;
        t.doneAt = null;
        t.origin = 'ai';
        t.sourceNoteId = noteId;
        t.battleId = battleId;
        provisional(t);
      });
    }

    for (const event of result.events) {
      const id = newId();
      ids.events!.push(id);
      await database.get<EventModel>('events').create((e) => {
        e._raw.id = id;
        e.title = event.title;
        e.eventDate = event.date;
        e.startTime = event.startTime;
        e.endTime = event.endTime;
        e.endDate = event.endDate;
        e.description = event.place;
        e.allDay = !event.startTime;
        e.kindRaw = 'event';
        e.recurrence = null;
        e.recurrenceDays = [];
        e.recurrenceUntil = null;
        e.priorityRaw = 0;
        e.autoRule = null;
        e.remindDaysBefore = null;
        e.categoryId = null;
        provisional(e);
      });
    }

    async function personFor(name: string) {
      const found = matchByName(known, name);
      if (found) return found;
      const id = newId();
      ids.people![name] = id;
      const model = await database.get<PersonModel>('people').create((p) => {
        p._raw.id = id;
        p.name = name.replace(/^@+/, '').trim();
        p.photoUrl = null;
        p.relationType = null;
        p.note = null;
        p.links = [];
        p.birthday = null;
        provisional(p);
      });
      const entry = { id, name: model.name, model };
      known.push(entry);
      return entry;
    }

    for (const item of result.personFacts) {
      const person = await personFor(item.person);
      const id = newId();
      ids.facts!.push(id);
      await database.get<FactModel>('facts').create((f) => {
        f._raw.id = id;
        f.personId = person.id;
        f.placeId = null;
        f.text = item.fact;
        f.origin = 'ai';
        f.sourceNoteId = noteId;
        provisional(f);
      });
    }

    // Shown at once; the PC sets the same birthday when the note arrives.
    for (const item of result.birthdays) {
      const person = await personFor(item.person);
      if (person.model.birthday === item.birthday) continue;
      await person.model.update((p) => {
        p.birthday = item.birthday;
      });
    }

    for (const item of result.places) {
      let place = matchByName(knownPlaces, item.name);
      if (!place) {
        const id = newId();
        ids.places![item.name] = id;
        await database.get<PlaceModel>('places').create((p) => {
          p._raw.id = id;
          p.name = item.name;
          p.address = item.address;
          p.note = null;
          p.origin = 'ai';
          p.sourceNoteId = noteId;
          provisional(p);
        });
        place = { id, name: item.name };
        knownPlaces.push(place);
      }
      const factIds: string[] = [];
      for (const text of item.facts) {
        const id = newId();
        factIds.push(id);
        await database.get<FactModel>('facts').create((f) => {
          f._raw.id = id;
          f.personId = null;
          f.placeId = place!.id;
          f.text = text;
          f.origin = 'ai';
          f.sourceNoteId = noteId;
          provisional(f);
        });
      }
      ids.placeFacts!.push(factIds);
    }

    // Eau: dictated from a socle → its notions go under it (the PC's
    // linkLearning; its fallback card comes with the next pull).
    const learntFor = learning[0]?.habitId ?? null;
    for (const { socle, source, ...card } of result.cards) {
      const habit = socle ? matchByName(socles, socle) : null;
      const teacher = source ? matchByName(known, source) : null;
      const id = newId();
      ids.cards!.push(id);
      await database.get<CardModel>('cards').create((c) => {
        c._raw.id = id;
        c.kind = card.kind;
        c.title = card.title;
        c.body = card.body;
        c.problem = card.problem;
        c.fix = card.fix;
        c.project = card.project;
        c.context = card.context;
        c.source = source;
        c.origin = 'ai';
        c.sourceNoteId = noteId;
        c.habitId = habit?.id ?? learntFor;
        c.personId = teacher?.id ?? null;
        c.applicationId = null;
        provisional(c);
      });
    }

    for (const item of result.applications) {
      const found = matchByName(knownApplications, item.company);
      let applicationId: string;
      if (found) {
        applicationId = found.id;
        if (item.status && item.status !== found.model.status) {
          await found.model.update((a) => {
            a.status = item.status!;
          });
        }
        ids.applications!.push('');
      } else {
        applicationId = newId();
        ids.applications!.push(applicationId);
        const model = await database.get<JobApplicationModel>('job_applications').create((a) => {
          a._raw.id = applicationId;
          a.company = item.company;
          a.role = item.role;
          a.status = item.status ?? 'applied';
          a.appliedAt = null;
          a.notes = item.notes;
          a.origin = 'ai';
          a.sourceNoteId = noteId;
          provisional(a);
        });
        knownApplications.push({ id: applicationId, name: item.company, model });
      }
      if (item.interviewDate) {
        const id = newId();
        ids.interviews!.push(id);
        await database.get<JobInterviewModel>('job_interviews').create((i) => {
          i._raw.id = id;
          i.applicationId = applicationId;
          i.date = item.interviewDate;
          i.notes = null;
          i.sourceNoteId = noteId;
          provisional(i);
        });
      } else {
        ids.interviews!.push('');
      }
      const notionIds: string[] = [];
      for (const notion of item.stumbledNotions) {
        const id = newId();
        notionIds.push(id);
        await database.get<CardModel>('cards').create((c) => {
          c._raw.id = id;
          c.kind = 'notion';
          c.title = notion.title;
          c.body = notion.body;
          c.problem = null;
          c.fix = null;
          c.project = null;
          c.context = 'work';
          c.source = null;
          c.origin = 'ai';
          c.sourceNoteId = noteId;
          c.habitId = null;
          c.personId = null;
          c.applicationId = applicationId;
          provisional(c);
        });
      }
      ids.notions!.push(notionIds);
    }

    // A draft, never logged to a meal — Mel reviews it (CIQUAL is on the phone).
    for (const recipe of result.recipes) {
      const id = newId();
      ids.recipes!.push(id);
      await database.get<RecipeDraftModel>('recipe_drafts').create((r) => {
        r._raw.id = id;
        r.name = recipe.name;
        r.portions = recipe.portions;
        r.ingredients = recipe.ingredients.map((ingredient) => {
          const [best] = searchLocalCiqual(ingredient.name);
          return {
            name: ingredient.name,
            grams: Math.round(ingredient.grams),
            match: best
              ? { name: best.name, calories: best.calories, protein: best.protein, carbs: best.carbs, fat: best.fat }
              : null,
          };
        });
        r.origin = 'ai';
        r.sourceNoteId = noteId;
        provisional(r);
      });
    }

    // Sorted: the note goes to the PC with what it gave.
    await note.update((n) => {
      n.sortedAt = new Date();
      n.phoneSort = { result, ids };
      n.syncKey = newId();
      n.pendingSync = true;
      n.updatedAt = new Date();
    });
  });
  await planHere(noteId);
}

// The evening examen away from the PC (app/examen.tsx): waits for its note
// to be sorted here — already under way, or started now — then says what
// it gave, as the PC's AI log would. null: not sorted (no network, no key).
export async function waitSortedHere(noteId: string, timeoutMs = 60_000): Promise<string[] | null> {
  void sortPendingHere();
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const [note] = await database.get<NoteModel>('notes').query(Q.where('id', noteId)).fetch();
    if (note?.sortedAt) return note.phoneSort ? sortSummaries(note.phoneSort.result) : [];
    if (!sortingNow.has(noteId) && (await aiRoute()) !== 'gemini') return null;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  return null;
}

function sortSummaries(result: SortResult): string[] {
  return [
    ...result.tasks.map((task) =>
      L().notes.sort.task(task.title, task.dueDate ? shortDueLabel(task.dueDate, task.dueTime) : ''),
    ),
    ...result.events.map((event) => L().notes.sort.event(event.title, shortDueLabel(event.date, event.startTime))),
    ...result.personFacts.map((item) => `${item.person} : ${item.fact}`),
    ...result.places.map((place) => L().notes.sort.place(place.name)),
    ...result.cards.map((card) => L().notes.sort.card(card.kind === 'stumble', card.title)),
    ...result.applications.map((application) => L().notes.sort.application(application.company)),
    ...result.recipes.map((recipe) => L().notes.sort.recipe(recipe.name)),
  ];
}
