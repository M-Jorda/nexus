import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

// Mel, 2026-10-05: one of Esprit's genres, written on the PC (by its AI or
// by Mel) and read here — see local-sync.ts (pull-only).
export class NoteGenreModel extends Model {
  static table = 'note_genres';

  @field('name') name!: string;
  @field('color') color!: string;
  @field('description') description!: string;
  @field('status') status!: string;
  @field('pending_sync') pendingSync!: boolean;
  @field('sync_key') syncKey!: string;
  @field('deleted') deleted!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
