import type { UserProfile } from '@nexus/types';
import { database } from './database';

// Story 27.1: the last profile read from the PC, kept on the phone (the
// energy estimate needs height, birth date and sex away from the PC).
const PROFILE_KEY = 'profile.me';

export async function saveProfile(profile: UserProfile): Promise<void> {
  await database.localStorage.set(PROFILE_KEY, JSON.stringify(profile));
}

export async function readProfile(): Promise<UserProfile | null> {
  try {
    const raw = await database.localStorage.get<string>(PROFILE_KEY);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}
