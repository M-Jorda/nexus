import { Q } from '@nozbe/watermelondb';
import * as FileSystem from 'expo-file-system/legacy';
import type { ApiResponse, WeightPhoto } from '@nexus/types';
import { apiClient } from '../api/client';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import { canReachPc } from './can-reach-pc';
import { database } from './database';
import { newId } from './id';
import type { WeightPhotoModel } from './models/WeightPhotoModel';

// Mel, 2026-10-04 — progress photos on a weigh-in's day. The file is copied
// into the app's documents (the gallery's original may be deleted), shown
// from there with or without the PC, and copied to the PC when it answers.

const DIR = `${FileSystem.documentDirectory}weight-photos/`;

export interface WeightPhotoRow {
  id: string;
  date: string;
  weightLogId: string | null;
  uri: string;
}

const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

function extensionOf(uri: string): string {
  const ext = uri.split('?')[0]!.split('.').pop()?.toLowerCase() ?? 'jpg';
  return MIME[ext] ? ext : 'jpg';
}

// Oldest first.
export async function listWeightPhotos(): Promise<WeightPhotoRow[]> {
  const rows = await database.get<WeightPhotoModel>('weight_photos').query(Q.where('deleted', false)).fetch();
  return rows
    .map((row) => ({ id: row.id, date: row.date, weightLogId: row.weightLogId, uri: row.localUri }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export async function addWeightPhoto(input: {
  date: string;
  weightLogId: string | null;
  sourceUri: string;
}): Promise<void> {
  const id = newId();
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
  const localUri = `${DIR}${id}.${extensionOf(input.sourceUri)}`;
  await FileSystem.copyAsync({ from: input.sourceUri, to: localUri });
  await database.write(async () => {
    await database.get<WeightPhotoModel>('weight_photos').create((row) => {
      row._raw.id = id;
      row.date = input.date;
      row.weightLogId = input.weightLogId;
      row.localUri = localUri;
      row.pushed = false;
      row.deleted = false;
      row.updatedAt = new Date();
    });
  });
  void syncWeightPhotos();
}

// Gone from the phone at once; the PC forgets it at the next sync.
export async function deleteWeightPhoto(id: string): Promise<void> {
  const row = await database.get<WeightPhotoModel>('weight_photos').find(id);
  await FileSystem.deleteAsync(row.localUri, { idempotent: true }).catch(() => undefined);
  await database.write(async () => {
    if (row.pushed) {
      await row.update((r) => {
        r.deleted = true;
        r.updatedAt = new Date();
      });
    } else {
      await row.destroyPermanently();
    }
  });
  void syncWeightPhotos();
}

let inFlight: Promise<void> | null = null;

// Sends the new photos, deletes the forgotten ones, and fetches the ones this
// phone doesn't have (a new phone). One at a time; never throws.
export function syncWeightPhotos(): Promise<void> {
  if (!canReachPc()) return Promise.resolve();
  inFlight ??= runPhotoSync()
    .catch((err) => console.warn('Weight photos sync failed', err))
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

async function runPhotoSync(): Promise<void> {
  const collection = database.get<WeightPhotoModel>('weight_photos');
  const rows = await collection.query().fetch();

  for (const row of rows.filter((r) => !r.pushed && !r.deleted)) {
    const ext = extensionOf(row.localUri);
    // The fields before the file (routes/weight/photos.ts).
    const form = new FormData();
    form.append('id', row.id);
    form.append('date', row.date);
    if (row.weightLogId) form.append('weightLogId', row.weightLogId);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    form.append('photo', { uri: row.localUri, name: `${row.id}.${ext}`, type: MIME[ext] } as any);
    await apiClient.post('/weight/photos', form);
    await database.write(() =>
      row.update((r) => {
        r.pushed = true;
      }),
    );
  }

  for (const row of rows.filter((r) => r.deleted)) {
    await apiClient.delete(`/weight/photos/${row.id}`);
    await database.write(() => row.destroyPermanently());
  }

  const res = await apiClient.get<ApiResponse<WeightPhoto[]>>('/weight/photos');
  const known = new Set(rows.map((r) => r.id));
  const missing = (res.data.data ?? []).filter((photo) => !known.has(photo.id));
  if (missing.length === 0) return;
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
  const base = useUiStore.getState().pcBaseUrl;
  const token = useAuthStore.getState().accessToken;
  if (!base || !token) return;
  for (const photo of missing) {
    const localUri = `${DIR}${photo.id}.jpg`;
    const download = await FileSystem.downloadAsync(`${base}/api/v1/weight/photos/${photo.id}/file`, localUri, {
      headers: { Authorization: `Bearer ${token}`, 'X-Client-Type': 'mobile' },
    });
    if (download.status !== 200) {
      await FileSystem.deleteAsync(localUri, { idempotent: true }).catch(() => undefined);
      continue;
    }
    await database.write(async () => {
      await collection.create((row) => {
        row._raw.id = photo.id;
        row.date = photo.date;
        row.weightLogId = photo.weightLogId;
        row.localUri = localUri;
        row.pushed = true;
        row.deleted = false;
        row.updatedAt = new Date();
      });
    });
  }
}
