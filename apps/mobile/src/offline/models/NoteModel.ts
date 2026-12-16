import { Model } from '@nozbe/watermelondb';
import { field, date, json, readonly } from '@nozbe/watermelondb/decorators';
import type { GenreProposal, NoteChoice, SortIds, SortResult } from '@nexus/types';

export interface PhoneSort {
  result: SortResult;
  ids: SortIds;
}

function sanitizeStringArray(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
}

function sanitizeProposal(raw: unknown): GenreProposal | null {
  const options = (raw as { options?: unknown } | null)?.options;
  return Array.isArray(options) ? { options: sanitizeStringArray(options) } : null;
}

function sanitizePhoneSort(raw: unknown): PhoneSort | null {
  if (!raw || typeof raw !== 'object') return null;
  const { result, ids } = raw as { result?: unknown; ids?: unknown };
  return result && typeof result === 'object' && ids && typeof ids === 'object'
    ? { result: result as SortResult, ids: ids as SortIds }
    : null;
}

function sanitizeChoice(raw: unknown): NoteChoice | null {
  return raw && typeof raw === 'object' ? (raw as NoteChoice) : null;
}

export class NoteModel extends Model {
  static table = 'notes';

  @field('content') content!: string;
  @json('tags_json', sanitizeStringArray) tags!: string[];
  @field('language') language!: string | null;
  @field('pending_sync') pendingSync!: boolean;
  // v13 (Story 26.6): the engine's key and tombstone.
  @field('sync_key') syncKey!: string | null;
  @field('deleted') deleted!: boolean | null;
  // v16 (Story 28.1): sorted by the PC's AI.
  @date('sorted_at') sortedAt!: Date | null;
  @field('audio_path') audioPath!: string | null;
  @field('pending_transcription') pendingTranscription!: boolean;
  // v21 (Mel, 2026-10-05): its place in Esprit — genre and importance (from
  // the PC), the AI's proposal while it hesitates, Mel's choice not sent yet.
  @field('genre_id') genreId!: string | null;
  @field('importance') importance!: string | null;
  @date('classified_at') classifiedAt!: Date | null;
  @json('genre_proposal_json', sanitizeProposal) genreProposal!: GenreProposal | null;
  @json('choice_json', sanitizeChoice) choice!: NoteChoice | null;
  // v26 (Mel, 2026-10-10): archived — out of the list, kept and searchable.
  @date('archived_at') archivedAt!: Date | null;
  // v28 (Mel, 2026-10-12): sorted on the phone (Gemini, the PC away) — the
  // result and the ids it gave, until the note reaches the PC.
  @json('sort_json', sanitizePhoneSort) phoneSort!: PhoneSort | null;
  // v29 (Mel, 2026-10-17): a fiche the AI wrote from Mel's notes — their ids
  // (empty for Mel's own notes).
  @json('source_ids_json', sanitizeStringArray) sourceIds!: string[];
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
