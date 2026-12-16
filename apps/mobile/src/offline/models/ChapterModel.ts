import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Story 31.5 — the week's chapter, written once by chapter-repo.ts (Gemini or the
// template) and synced by the engine (local-sync.ts, 'chapter').
export class ChapterModel extends Model {
  static table = 'chapters';

  // The Monday of the week, "YYYY-MM-DD".
  @field('week_start') weekStart!: string;
  @field('text') text!: string;
  @field('origin') origin!: 'gemini' | 'template';
  @field('region_id') regionId!: string;
  // JSON: the facts the text was written from.
  @field('facts') facts!: string;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;

  get factsObject(): Record<string, unknown> {
    try {
      const parsed: unknown = JSON.parse(this.facts);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
}
