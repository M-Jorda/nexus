import { Q } from '@nozbe/watermelondb';
import type { JournalAnswer, JournalEntry } from '@nexus/types';
import { database } from './database';
import { newId } from './id';
import { runSync } from './sync-executor';
import type { JournalEntryModel } from './models/JournalEntryModel';

// Mel, 2026-10-06 — the journal: one page a day, on the phone first, sent to
// the PC by the sync engine (journal_entry).

const alive = Q.where('deleted', Q.notEq(true));

function toEntry(row: JournalEntryModel): JournalEntry {
  return {
    id: row.id,
    date: row.date,
    mood: row.mood ?? null,
    answers: row.answers ?? null,
    content: row.content ?? '',
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listJournalEntries(): Promise<JournalEntry[]> {
  const rows = await database.get<JournalEntryModel>('journal_entries').query(alive).fetch();
  return rows.map(toEntry).sort((a, b) => b.date.localeCompare(a.date));
}

export async function getJournalEntry(date: string): Promise<JournalEntry | null> {
  const [row] = await database.get<JournalEntryModel>('journal_entries').query(Q.where('date', date), alive).fetch();
  return row ? toEntry(row) : null;
}

// The pages written before this day (the first seven are the introduction).
export async function journalPagesBefore(date: string): Promise<number> {
  return database
    .get<JournalEntryModel>('journal_entries')
    .query(alive, Q.where('date', Q.lt(date)))
    .fetchCount();
}

// Writes what is given on the day's page, creating it if needed.
export async function saveJournalEntry(
  date: string,
  patch: { mood?: number | null; answers?: JournalAnswer[] | null; content?: string },
): Promise<void> {
  await database.write(async () => {
    const collection = database.get<JournalEntryModel>('journal_entries');
    const [existing] = await collection.query(Q.where('date', date)).fetch();
    const fill = (row: JournalEntryModel) => {
      if (patch.mood !== undefined) row.mood = patch.mood;
      if (patch.answers !== undefined) row.answers = patch.answers;
      if (patch.content !== undefined) row.content = patch.content;
      row.deleted = false;
      row.syncKey = newId();
      row.pendingSync = true;
      row.updatedAt = new Date();
    };
    if (existing) {
      await existing.update(fill);
    } else {
      await collection.create((row) => {
        row._raw.id = newId();
        row.date = date;
        row.mood = null;
        row.answers = null;
        row.content = '';
        fill(row);
      });
    }
  });
  void runSync();
}
