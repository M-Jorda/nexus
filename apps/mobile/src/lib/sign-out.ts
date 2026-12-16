import * as Notifications from 'expo-notifications';
import { database } from '../offline/database';
import { runSync } from '../offline/sync-executor';
import { useAuthStore } from '../store/auth.store';
import { useSyncStore } from '../store/sync.store';
import * as authApi from '../api/auth.api';
import * as secureStore from './secure-store';
import { queryClient, queryPersister } from './query-client';
import { forgetAudio } from './audio-player';

// Mel, 2026-11-04 — « peut-on se déconnecter de son compte ? »: one phone, one
// account at a time. The phone's database holds the account's own rows (meals,
// weighings, sessions…) and their sync marks: signing out empties it, so the
// next account starts clean and gets only its own from the server (the first
// pull after a sign-in reads everything back). What belongs to the phone
// stays: the server's address, the Gemini key and the Accueil layout
// (SecureStore, untouched), and the settings below.
const PHONE_SETTINGS = [
  'ui.locale',
  'ui.weightUnit',
  'ui.appearance',
  'ui.consent.v1',
  'ui.startSpace',
  'ui.reminders',
  'ui.sessionMeasure.v2',
  'ui.update.dismissed',
  'health.enabled',
];

// The changes not on the server yet, after one more try to send them.
export async function unsentChanges(): Promise<number> {
  await Promise.race([runSync(), new Promise((resolve) => setTimeout(resolve, 15_000))]);
  await useSyncStore.getState().refreshPendingCount();
  return useSyncStore.getState().pendingCount;
}

// `deleted`: the account is already gone from the server (« Supprimer mon
// compte »), nothing to tell it.
export async function signOut(deleted = false): Promise<void> {
  // The server forgets the session (best effort: away, it expires by itself).
  if (!deleted) await authApi.logout().catch(() => undefined);
  const kept = await Promise.all(
    PHONE_SETTINGS.map(async (key) => [key, await database.localStorage.get<unknown>(key).catch(() => null)] as const),
  );
  // The screens of the account close first (app/_layout.tsx shows the login).
  useAuthStore.getState().clearSession();
  await secureStore.clearRefreshToken();
  await new Promise((resolve) => setTimeout(resolve, 400));
  await database.write(() => database.unsafeResetDatabase());
  for (const [key, value] of kept) {
    if (value !== null && value !== undefined) await database.localStorage.set(key, value).catch(() => undefined);
  }
  queryClient.clear();
  await Promise.resolve(queryPersister.removeClient()).catch(() => undefined);
  // The account's reminders (sessions, rests…): the next one schedules its own.
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
  // Savoir's audios: silence, and the downloads go with the account.
  await forgetAudio().catch(() => undefined);
  useSyncStore.setState({ pendingCount: 0 });
}
