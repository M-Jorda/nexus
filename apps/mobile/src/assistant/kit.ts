import { restoreRows, type RowCopy } from '../offline/restore';
import type { AiAnswerer } from '../ai/ai-json';
import type { FeatureId } from '../features';
import { dayKeyDate, formatDate } from '../i18n/format';
import { L } from '../i18n';
import { loadText } from '../lib/units';

// Mel, 2026-11-04 — the assistant cut by feature: each feature brings what
// it reads, what it can create and how what it read changes (its provider,
// src/<feature>/assistant.ts); src/lib/assistant.ts only asks the AI and
// runs the actions. A feature that is off is neither read nor offered.

export interface ChatTurn {
  role: 'me' | 'ai';
  text: string;
}

export interface DoneAction {
  label: string;
  undo: () => Promise<void>;
}

// Changes waiting for « Oui » (a deletion, or more than 3 at once).
export interface PendingActions {
  labels: string[];
  confirm: () => Promise<DoneAction[]>;
}

export interface AssistantReply {
  reply: string;
  done: DoneAction[];
  pending: PendingActions | null;
  // What it read to answer (« Note du 3 oct. », « Tâche : … »).
  sources: string[];
  // Proposed but refused by the checks (an unknown exercise, a bad date).
  skipped: number;
  by: AiAnswerer;
}

// A PDF or a photo joined to the request.
export interface AssistantFile {
  name: string;
  uri: string;
  mimeType: string;
  base64: string;
}

// One action, checked, then run (or held for « Oui »).
export interface Op {
  label: string;
  // A deletion: always confirmed first.
  destructive: boolean;
  run: () => Promise<DoneAction>;
}

// Something the assistant read, by its ref (« N2 »): how it is named, and
// what a « change » of the answer does to it (null: nothing to do).
export interface AssistantItem {
  label: string;
  change: (change: Record<string, unknown>) => Op | null;
}

export interface ReadKit {
  today: string;
  // The request's words, and those the AI asked for on a second look.
  words: string[];
  // A second look (the AI asked for more).
  second: boolean;
  // What this provider kept from the first look.
  kept: unknown;
  // A new ref with this prefix (« E » → « E1 », « E2 »…).
  ref: (prefix: string, item: AssistantItem) => string;
  // A ref of its own making (« S1.2.3 »).
  refAs: (key: string, item: AssistantItem) => void;
}

export interface BuildKit {
  today: string;
  kept: unknown;
  // One proposal refused by the checks.
  skip: () => void;
}

export interface AssistantProvider {
  feature: FeatureId;
  // The lists it creates, in the answer's schema.
  schema?: Record<string, object>;
  // The fields a « change » of its refs may carry.
  changeFields?: Record<string, object>;
  // What it reads, as lines for the prompt (with its refs); `kept` comes back
  // to it on a second look, and to `build`.
  read?: (kit: ReadKit) => Promise<{ lines: string[]; kept?: unknown }>;
  // The prompt: what it can create (« - meals : … »), and the fields of a
  // change of its refs (« food, quantity, calories pour un repas »).
  creates?: (who: string) => string[];
  changes?: string;
  // Other actions on its refs (« "done" ou "reopen" (une tâche) »).
  actions?: string;
  // It reads notes: the AI may ask for more words (« needs »).
  searches?: boolean;
  build?: (answer: Record<string, unknown>, kit: BuildKit) => Op[];
  // A joined file it reads by itself (a scale's screen): the whole reply.
  takeFile?: (file: AssistantFile) => Promise<AssistantReply | null>;
  // A joined file kept as one of its items (a note « Pour NEXUS »).
  keepFile?: (file: AssistantFile, summary: string) => Op;
}

export const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const BIRTHDAY = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export const STRING = { type: 'STRING' };
export const NUMBER = { type: 'NUMBER' };

export const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';
export const num = (value: unknown, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= max ? value : null;
export const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    : [];
export const short = (value: string, max = 60) => (value.length > max ? `${value.slice(0, max)}…` : value);
export const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();

// A changed field: "" or absent = unchanged; "null" = cleared (a date, a time).
export function changed(value: unknown, pattern: RegExp): string | null | undefined {
  const raw = text(value, 40);
  if (!raw) return undefined;
  if (raw === 'null') return null;
  return pattern.test(raw) ? raw : undefined;
}

export function addDays(key: string, days: number): string {
  const [year, month, day] = key.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

// « Mardi 4 novembre »: a day key as read, in the language in use.
export function dayName(key: string): string {
  const label = formatDate(dayKeyDate(key), { weekday: 'long', day: 'numeric', month: 'long' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// « Mardi 4 novembre à 9 h 30 ».
export const when = (date: string, time: string | null): string => L().assistant.at(dayName(date), time);

// « 82,5 » in French, « 82.5 » in English: a weight as read, in the unit
// shown (the texts add « kg » or « lb »).
export const kg = (value: number): string => loadText(value);

// A deletion: the rows copied just before they go, so « Annuler » puts them
// back as they were — same id, same links (offline/restore.ts).
export function deleteOp(
  label: string,
  copy: () => Promise<RowCopy[]>,
  run: () => Promise<void>,
  restore: (copies: RowCopy[]) => Promise<void> = restoreRows,
): Op {
  return {
    label: L().assistant.op.remove(label),
    destructive: true,
    run: async () => {
      const copies = await copy();
      await run();
      return { label: L().assistant.op.removed(label), undo: () => restore(copies) };
    },
  };
}

// An update: done, then undone by putting `back` again.
export function changeOp(label: string, run: () => Promise<unknown>, done: string, back: () => Promise<unknown>): Op {
  return {
    label: L().assistant.op.change(label),
    destructive: false,
    run: async () => {
      await run();
      return { label: done, undo: () => back().then(() => undefined) };
    },
  };
}

// A creation: done, then undone.
export function createOp(label: string, run: () => Promise<() => Promise<unknown>>): Op {
  return {
    label,
    destructive: false,
    run: async () => {
      const undo = await run();
      return { label, undo: () => undo().then(() => undefined) };
    },
  };
}
