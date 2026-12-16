import { Model } from '@nozbe/watermelondb';
import { field, json, readonly, date } from '@nozbe/watermelondb/decorators';
import type { PersonLink, PersonLinkType } from '@nexus/types';

const LINK_TYPES: PersonLinkType[] = ['phone', 'email', 'github', 'linkedin', 'website'];

// Validates `type` against the known enum, not just "is a string" — a
// corrupted or future-schema local row would otherwise survive into the UI
// and index LINK_LABELS/ENTRY_LABEL with an unrecognised key.
function sanitizeLinks(raw: unknown): PersonLink[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter(
    (v): v is PersonLink =>
      typeof v === 'object' &&
      v !== null &&
      LINK_TYPES.includes((v as PersonLink).type) &&
      typeof (v as PersonLink).value === 'string',
  );
}

export class PersonModel extends Model {
  static table = 'people';

  @field('name') name!: string;
  @field('photo_url') photoUrl!: string | null;
  @field('relation_type') relationType!: string | null;
  @field('note') note!: string | null;
  @json('links_json', sanitizeLinks) links!: PersonLink[];
  @field('pending_sync') pendingSync!: boolean;
  // v13 (Story 26.6): the engine's key and tombstone; "MM-DD".
  @field('sync_key') syncKey!: string | null;
  @field('deleted') deleted!: boolean | null;
  @field('birthday') birthday!: string | null;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
}
