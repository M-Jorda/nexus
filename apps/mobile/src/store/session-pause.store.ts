import { create } from 'zustand';
import { database } from '../offline/database';
import * as trainingRepo from '../offline/training-repo';

// Mel, 2026-11-30 — « mettre la session en cours en pause, je dois faire un
// truc qui me prend quelques minutes; je peux le faire sur la montre »: when
// the session was paused (kept on the phone, through a restart). Resuming
// moves the session's start forward by the pause, so its duration — end minus
// start, everywhere — leaves the pause out, with nothing new to sync.
const KEY = 'sport.pausedSessions';

interface SessionPauseState {
  // workout id → paused at (ms since epoch).
  pausedAt: Record<string, number>;
  hydrate: () => Promise<void>;
  pause: (workoutId: string) => Promise<void>;
  resume: (workoutId: string) => Promise<void>;
}

async function keep(pausedAt: Record<string, number>): Promise<void> {
  await database.localStorage.set(KEY, JSON.stringify(pausedAt)).catch(() => undefined);
}

export const useSessionPauseStore = create<SessionPauseState>((set, get) => ({
  pausedAt: {},
  hydrate: async () => {
    try {
      const raw = await database.localStorage.get<string>(KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      if (parsed && typeof parsed === 'object') set({ pausedAt: parsed as Record<string, number> });
    } catch {
      // Unreadable: no pause.
    }
  },
  pause: async (workoutId) => {
    if (get().pausedAt[workoutId] !== undefined) return;
    const pausedAt = { ...get().pausedAt, [workoutId]: Date.now() };
    set({ pausedAt });
    await keep(pausedAt);
  },
  resume: async (workoutId) => {
    const since = get().pausedAt[workoutId];
    if (since === undefined) return;
    const { [workoutId]: _done, ...pausedAt } = get().pausedAt;
    await trainingRepo.shiftWorkoutStart(workoutId, Date.now() - since);
    set({ pausedAt });
    await keep(pausedAt);
  },
}));

// The time a session's clock reads: frozen at the pause.
export const sessionNow = (pausedAt: number | undefined, now: number): number => pausedAt ?? now;
