import { Q, type Model } from '@nozbe/watermelondb';
import { database } from './database';
import { newId } from './id';
import { runSync } from './sync-executor';

// Mel, 2026-10-12 — « Annuler » a deletion as it was: the rows are copied
// (their raw columns) just before they go, and put back under their own ids
// — a person with its facts and mentions, a task with its origin, its note
// and its project, an event with its recurrence and category, a note with
// its genre, a session with its exercises and sets. Still on the phone (its
// delete not sent yet): marked alive again. Gone (sent, or dropped as a
// child the PC cascades): rebuilt from the copy. Either way it goes to the
// PC again as a create.

export interface RowCopy {
  table: string;
  raw: Record<string, unknown>;
}

type SyncedRow = Model & { deleted: boolean | null; pendingSync: boolean; syncKey: string | null; updatedAt: Date };

// The rows of a table by id, or by a column (`person_id`, `workout_log_id`…).
export async function copyRows(table: string, ids: string[], column = 'id'): Promise<RowCopy[]> {
  if (ids.length === 0) return [];
  const rows = await database
    .get(table)
    .query(Q.where(column, Q.oneOf(ids)), Q.where('deleted', Q.notEq(true)))
    .fetch();
  return rows.map((row) => ({ table, raw: { ...(row._raw as unknown as Record<string, unknown>) } }));
}

// A note rebuilt carries its place in Esprit as Mel's choice (the PC files
// it from that, as for any choice).
function noteChoice(raw: Record<string, unknown>): string | null {
  const choice = {
    ...(typeof raw.importance === 'string' && raw.importance && { importance: raw.importance }),
    ...(typeof raw.genre_id === 'string' && raw.genre_id && { genreId: raw.genre_id }),
    ...(typeof raw.archived_at === 'number' && raw.archived_at > 0 && { archived: true }),
  };
  return Object.keys(choice).length > 0 ? JSON.stringify(choice) : null;
}

// Parents first (a person before its facts, a session before its exercises).
export async function restoreRows(copies: RowCopy[]): Promise<void> {
  await database.write(async () => {
    const batch: Model[] = [];
    for (const { table, raw } of copies) {
      const collection = database.get(table);
      const id = String(raw.id);
      const [existing] = (await collection.query(Q.where('id', id)).fetch()) as SyncedRow[];
      if (existing) {
        batch.push(
          existing.prepareUpdate((row) => {
            const synced = row as SyncedRow;
            synced.deleted = false;
            synced.pendingSync = true;
            synced.syncKey = newId();
            synced.updatedAt = new Date();
          }),
        );
        continue;
      }
      const { _status: _ignoredStatus, _changed: _ignoredChanged, ...columns } = raw;
      batch.push(
        collection.prepareCreateFromDirtyRaw({
          ...columns,
          ...(table === 'notes' && { choice_json: noteChoice(raw) ?? raw.choice_json ?? null }),
          id,
          deleted: false,
          pending_sync: true,
          sync_key: newId(),
          updated_at: Date.now(),
        }),
      );
    }
    if (batch.length > 0) await database.batch(...batch);
  });
  void runSync();
}

// A session's rows (training): the PC never takes back a row whose delete
// reached it (training-sync.ts, ENTITY_DELETED). Still on the phone → as
// above, same ids; gone → rebuilt whole under new ids (nothing points at a
// session from outside), the links between the copied rows following.
export async function restoreTrainingRows(copies: RowCopy[]): Promise<void> {
  const first = copies[0];
  if (!first) return;
  const [stillHere] = await database
    .get(first.table)
    .query(Q.where('id', String(first.raw.id)))
    .fetch();
  if (stillHere) return restoreRows(copies);
  const copied = new Set(copies.map(({ raw }) => String(raw.id)));
  const fresh = new Map<string, string>();
  const idOf = (value: unknown): unknown => {
    const key = String(value);
    if (!copied.has(key)) return value;
    if (!fresh.has(key)) fresh.set(key, newId());
    return fresh.get(key);
  };
  await restoreRows(
    copies.map(({ table, raw }) => ({
      table,
      raw: {
        ...raw,
        id: idOf(raw.id),
        ...(table === 'workout_exercises' && { workout_log_id: idOf(raw.workout_log_id) }),
        ...(table === 'workout_sets' && { workout_exercise_id: idOf(raw.workout_exercise_id) }),
      },
    })),
  );
}
