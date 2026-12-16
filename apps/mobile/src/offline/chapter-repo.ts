import { Q } from '@nozbe/watermelondb';
import {
  chapterDecision,
  chapterFacts,
  chapterHasMaterial,
  chapterText,
  chapterToWrite,
  type ChapterFacts,
  type ChapterOrigin,
} from '@nexus/types';
import { database } from './database';
import { newId } from './id';
import { localDayKey } from '../lib/format';
import { readChapterBasis } from './xp-repo';
import { askChapter } from '../ai/chapter-here';
import type { ChapterModel } from './models/ChapterModel';

// Story 31.5 — the weekly chapter, on the phone, offline: written ONCE per week,
// from the week's facts (pure rules in @nexus/types xp-adventure.ts), by Gemini
// when it can be reached (same direct call as the coach's weekly text) and by
// the template otherwise. Never blocks the UI, never runs twice at once, never
// rewrites an existing chapter. Grants no XP.

export interface ChapterEntry {
  id: string;
  weekStart: string;
  text: string;
  origin: ChapterOrigin;
  regionId: string;
  createdAt: number;
}

// Newest week first.
export async function readChapters(): Promise<ChapterEntry[]> {
  const rows = await database
    .get<ChapterModel>('chapters')
    .query(Q.where('deleted', Q.notEq(true)), Q.sortBy('week_start', Q.desc))
    .fetch();
  return rows.map((row) => ({
    id: row.id,
    weekStart: row.weekStart,
    text: row.text,
    origin: row.origin,
    regionId: row.regionId,
    createdAt: row.createdAt.getTime(),
  }));
}

type Listener = () => void;
const listeners = new Set<Listener>();
export function onChaptersChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let running: Promise<boolean> | null = null;
// After a "wait" (Gemini unreachable during the grace period), do not ask again for a while.
const RETRY_AFTER_MS = 30 * 60 * 1000;
let waitUntil = 0;

// Writes the chapter of the week that just ended, if it is due and not there yet.
// Resolves true when a chapter was written. Never throws; a call made while one is
// running joins it (never two at once).
export function writeChapterIfDue(now: Date = new Date()): Promise<boolean> {
  if (running) return running;
  if (now.getTime() < waitUntil) return Promise.resolve(false);
  running = (async () => {
    try {
      return await writeOnce(now);
    } catch (err) {
      console.warn('Chapter failed', err);
      return false;
    } finally {
      running = null;
    }
  })();
  return running;
}

async function exists(weekStart: string): Promise<boolean> {
  // A deleted (tombstoned) chapter counts too: a week's chapter is written once.
  const rows = await database.get<ChapterModel>('chapters').query(Q.where('week_start', weekStart)).fetch();
  return rows.length > 0;
}

async function writeOnce(now: Date): Promise<boolean> {
  const today = localDayKey(now);
  const known = await database.get<ChapterModel>('chapters').query().fetch();
  const weekStart = chapterToWrite(
    today,
    now.getHours(),
    known.map((row) => row.weekStart),
  );
  if (!weekStart) return false;
  const facts: ChapterFacts = chapterFacts(await readChapterBasis(weekStart, today));
  // A week with nothing in it is not written: no empty chapter.
  if (!chapterHasMaterial(facts)) {
    // Do not read the ledger again at every scan for a week that has nothing.
    waitUntil = now.getTime() + RETRY_AFTER_MS;
    return false;
  }
  const ask = await askChapter(facts);
  const decision = chapterDecision(ask.attempt, today, weekStart);
  if (decision === 'wait') {
    waitUntil = now.getTime() + RETRY_AFTER_MS;
    return false;
  }
  const { text, origin } = chapterText(facts, decision === 'gemini' ? ask.check : null);
  // The answer took a while: another pass (or a sync from another phone) may have written it.
  if (await exists(weekStart)) return false;
  await database.write(async () => {
    await database.get<ChapterModel>('chapters').create((record) => {
      record._raw.id = newId();
      record.weekStart = weekStart;
      record.text = text;
      record.origin = origin;
      record.regionId = facts.regionId;
      record.facts = JSON.stringify(facts);
      record.syncKey = newId();
      record.pendingSync = true;
      record.deleted = false;
      record.updatedAt = new Date();
    });
  });
  listeners.forEach((listener) => listener());
  void import('./sync-executor').then((module) => module.runSync()).catch(() => undefined);
  return true;
}
