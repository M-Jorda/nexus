import { Q } from '@nozbe/watermelondb';
import * as FileSystem from 'expo-file-system/legacy';
import type { ApiResponse, ExercisePhoto } from '@nexus/types';
import { apiClient } from '../api/client';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import { canReachPc } from './can-reach-pc';
import { database } from './database';
import { newId } from './id';
import type { ExercisePhotoModel } from './models/ExercisePhotoModel';

// Story 30.4 — my own photo of an exercise, one per exercise. As the weigh-in
// photos (photo-repo.ts): copied into the app's documents, shown from there
// with or without the PC, and copied to the PC when it answers. Never sent to
// an AI.

const DIR = `${FileSystem.documentDirectory}exercise-photos/`;

const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

function extensionOf(uri: string): string {
  const ext = uri.split('?')[0]!.split('.').pop()?.toLowerCase() ?? 'jpg';
  return MIME[ext] ? ext : 'jpg';
}

const photos = () => database.get<ExercisePhotoModel>('exercise_photos');

const liveRows = (exerciseId: string) =>
  photos().query(Q.where('exercise_id', exerciseId), Q.where('deleted', false)).fetch();

const removeFile = (uri: string) => FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);

export async function getExercisePhoto(exerciseId: string): Promise<{ id: string; uri: string } | null> {
  const [row] = await liveRows(exerciseId);
  return row ? { id: row.id, uri: row.localUri } : null;
}

// A tombstone even for a photo not marked as sent: its upload may be under
// way (or its answer lost), and the PC must forget it too. Inside a write, and
// read there: a download may have just added one.
async function forgetLive(exerciseId: string): Promise<ExercisePhotoModel[]> {
  const rows = await liveRows(exerciseId);
  for (const row of rows) {
    await row.update((r) => {
      r.deleted = true;
      r.updatedAt = new Date();
    });
  }
  return rows;
}

// A first photo, or a replacement of the one there.
export async function setExercisePhoto(exerciseId: string, sourceUri: string): Promise<void> {
  const id = newId();
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
  const localUri = `${DIR}${id}.${extensionOf(sourceUri)}`;
  await FileSystem.copyAsync({ from: sourceUri, to: localUri });
  const previous = await database.write(async () => {
    const forgotten = await forgetLive(exerciseId);
    await photos().create((row) => {
      row._raw.id = id;
      row.exerciseId = exerciseId;
      row.localUri = localUri;
      row.pushed = false;
      row.deleted = false;
      row.updatedAt = new Date();
    });
    return forgotten;
  });
  await Promise.all(previous.map((row) => removeFile(row.localUri)));
  void syncExercisePhotos();
}

// Gone from the phone at once; the PC forgets it at the next sync.
export async function removeExercisePhoto(exerciseId: string): Promise<void> {
  const rows = await database.write(() => forgetLive(exerciseId));
  await Promise.all(rows.map((row) => removeFile(row.localUri)));
  void syncExercisePhotos();
}

let inFlight: Promise<void> | null = null;
let runAgain = false;

// Sends the new photos, deletes the forgotten ones, and fetches the ones this
// phone doesn't have (a new phone). One at a time, once more if asked while
// running (a photo taken meanwhile); never throws.
export function syncExercisePhotos(): Promise<void> {
  if (!canReachPc()) return Promise.resolve();
  if (inFlight) {
    runAgain = true;
    return inFlight;
  }
  inFlight = syncUntilSettled();
  return inFlight;
}

async function syncUntilSettled(): Promise<void> {
  do {
    runAgain = false;
    await runPhotoSync().catch((err) => console.warn('Exercise photos sync failed', err));
  } while (runAgain && canReachPc());
  // Cleared in the same turn as the last check: no request falls in between.
  inFlight = null;
}

const downloadListeners = new Set<(exerciseId: string) => void>();

// A photo fetched from the PC in the background, for the screen showing it.
export function onExercisePhotoDownloaded(listener: (exerciseId: string) => void): () => void {
  downloadListeners.add(listener);
  return () => {
    downloadListeners.delete(listener);
  };
}

async function runPhotoSync(): Promise<void> {
  const rows = await photos().query().fetch();

  for (const row of rows.filter((r) => !r.pushed && !r.deleted)) {
    const ext = extensionOf(row.localUri);
    // The fields before the file (routes/exercises/photos.ts).
    const form = new FormData();
    form.append('id', row.id);
    form.append('exerciseId', row.exerciseId);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    form.append('photo', { uri: row.localUri, name: `${row.id}.${ext}`, type: MIME[ext] } as any);
    try {
      await apiClient.post('/exercises/photos', form);
    } catch (err) {
      // An exercise the PC doesn't have yet: next time, the others now.
      console.warn('Exercise photo not sent', err);
      continue;
    }
    await database.write(() =>
      row.update((r) => {
        r.pushed = true;
      }),
    );
  }

  for (const row of rows.filter((r) => r.deleted)) {
    await apiClient.delete(`/exercises/photos/${row.id}`);
    await database.write(() => row.destroyPermanently());
  }

  const res = await apiClient.get<ApiResponse<ExercisePhoto[]>>('/exercises/photos');
  const known = new Set((await photos().query().fetch()).map((r) => r.id));
  const missing = (res.data.data ?? []).filter((photo) => !known.has(photo.id));
  if (missing.length === 0) return;
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
  const base = useUiStore.getState().pcBaseUrl;
  const token = useAuthStore.getState().accessToken;
  if (!base || !token) return;
  for (const photo of missing) {
    const localUri = `${DIR}${photo.id}.jpg`;
    const download = await FileSystem.downloadAsync(`${base}/api/v1/exercises/photos/${photo.id}/file`, localUri, {
      headers: { Authorization: `Bearer ${token}`, 'X-Client-Type': 'mobile' },
    });
    if (download.status !== 200) {
      await removeFile(localUri);
      continue;
    }
    const replaced = await database.write(async () => {
      const current = await liveRows(photo.exerciseId);
      // A photo of this exercise still waiting to be sent is the newer one.
      if (current.some((row) => !row.pushed)) return null;
      // Replaced on the PC: one photo per exercise here too.
      for (const row of current) await row.destroyPermanently();
      await photos().create((row) => {
        row._raw.id = photo.id;
        row.exerciseId = photo.exerciseId;
        row.localUri = localUri;
        row.pushed = true;
        row.deleted = false;
        row.updatedAt = new Date();
      });
      return current;
    });
    if (!replaced) {
      await removeFile(localUri);
      continue;
    }
    await Promise.all(replaced.map((row) => removeFile(row.localUri)));
    downloadListeners.forEach((listener) => listener(photo.exerciseId));
  }
}
