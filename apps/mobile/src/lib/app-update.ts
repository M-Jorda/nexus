import { apiClient } from '../api/client';
import { database } from '../offline/database';
import { EDITION } from '../features';
import { useUiStore } from '../store/ui.store';
import { locale } from '../i18n';
import { readProfile } from '../offline/profile-store';
import { todayDateKey } from './format';

// Mel, 2026-11-04 (NEXUS Alpha) — « Mise à jour disponible »: the build
// number written in the APK when it is built (EXPO_PUBLIC_NEXUS_BUILD,
// YYYYMMDDHHmm), against the latest one the NEXUS server knows for this
// edition (apps/api/src/routes/app). No build number (Metro, dev): never asks.

export const APP_BUILD: number | null = Number(process.env.EXPO_PUBLIC_NEXUS_BUILD) || null;

export interface AppLatest {
  build: number;
  version: string | null;
  file: string | null;
  url: string | null;
  notes: Record<string, string>;
}

// Mel, 2026-11-04 — « ne pas bloquer, mais juste ne plus donner de MAJ »: past
// its end of beta (from its invitation code), an account is offered no new
// build; `betaEndedOn` says since when (the app keeps working).
export interface UpdateState {
  latest: AppLatest | null;
  betaEndedOn: string | null;
}

export async function fetchLatest(): Promise<UpdateState> {
  const res = await apiClient.get<{ data: UpdateState | null }>('/app/latest', {
    params: { edition: EDITION },
    timeout: 8_000,
  });
  return { latest: res.data.data?.latest ?? null, betaEndedOn: res.data.data?.betaEndedOn ?? null };
}

// The end of beta as the phone last read it in the profile (the background
// task has no session to ask with): past, no notification either.
async function betaOverHere(): Promise<boolean> {
  const endsOn = (await readProfile().catch(() => null))?.personalInfo?.betaEndsOn;
  return typeof endsOn === 'string' && endsOn < todayDateKey();
}

// Newer than this APK, and not put off with « Plus tard ».
export const isNewer = (latest: AppLatest | null, dismissed: number | null): latest is AppLatest =>
  latest !== null && APP_BUILD !== null && latest.build > APP_BUILD && latest.build !== dismissed;

// Where the APK is downloaded from: its own address, or the server's folder.
export function downloadUrl(latest: AppLatest): string | null {
  if (latest.url) return latest.url;
  const base = useUiStore.getState().pcBaseUrl;
  return base && latest.file ? `${base}/api/v1/app/files/${encodeURIComponent(latest.file)}` : null;
}

// The notes in the app's language (else French, else none).
export const updateNotes = (latest: AppLatest): string | null => latest.notes[locale()] ?? latest.notes.fr ?? null;

const DISMISSED = 'ui.update.dismissed';

export async function dismissedBuild(): Promise<number | null> {
  const raw = await database.localStorage.get<string>(DISMISSED).catch(() => null);
  return Number(raw) || null;
}

export async function dismissBuild(build: number): Promise<void> {
  await database.localStorage.set(DISMISSED, String(build)).catch(() => undefined);
}

// Mel, 2026-11-04 — « comment les users sauront qu'il y a une nouvelle
// build ? »: the background task (notifications/coach-background.ts) asks too,
// at most every 6 hours, and notifies each newer build once.
const NOTIFIED = 'ui.update.notified';
const CHECKED = 'ui.update.checkedAt';
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

// The build to notify now, or null (none, already notified, put off, checked lately).
export async function buildToNotify(): Promise<AppLatest | null> {
  if (APP_BUILD === null) return null;
  const checked = Number(await database.localStorage.get<string>(CHECKED).catch(() => null)) || 0;
  if (Date.now() - checked < CHECK_EVERY_MS) return null;
  if (await betaOverHere()) return null;
  const latest = (await fetchLatest().catch(() => null))?.latest ?? null;
  await database.localStorage.set(CHECKED, String(Date.now())).catch(() => undefined);
  const notified = Number(await database.localStorage.get<string>(NOTIFIED).catch(() => null)) || null;
  return isNewer(latest, await dismissedBuild()) && latest.build !== notified ? latest : null;
}

export async function markNotified(build: number): Promise<void> {
  await database.localStorage.set(NOTIFIED, String(build)).catch(() => undefined);
}

const ENDED_SEEN = 'ui.beta.endedSeen';

// The « bêta terminée » card closed for this end date.
export async function endedSeen(): Promise<string | null> {
  return (await database.localStorage.get<string>(ENDED_SEEN).catch(() => null)) ?? null;
}

export async function markEndedSeen(endsOn: string): Promise<void> {
  await database.localStorage.set(ENDED_SEEN, endsOn).catch(() => undefined);
}
