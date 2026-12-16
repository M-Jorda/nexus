import { Model } from '@nozbe/watermelondb';
import { date, field, json, readonly } from '@nozbe/watermelondb/decorators';
import type { JournalAnswer } from '@nexus/types';

// Only well-formed { question, answer } pairs are kept on read.
export function sanitizeAnswers(raw: unknown): JournalAnswer[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .filter(
      (item): item is JournalAnswer =>
        !!item && typeof item.question === 'string' && typeof item.answer === 'string' && !!item.question.trim(),
    )
    .map((item) => ({ question: item.question, answer: item.answer }));
}

// Mel, 2026-10-06 — the journal: one page a day, synced (local-sync.ts).
export class JournalEntryModel extends Model {
  static table = 'journal_entries';

  @field('date') date!: string;
  @field('mood') mood!: number | null;
  @json('answers_json', sanitizeAnswers) answers!: JournalAnswer[] | null;
  @field('content') content!: string;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
