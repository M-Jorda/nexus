import { create } from 'zustand';

interface RestTimerState {
  // The session whose rest is running, and when it ends (ms since epoch).
  workoutId: string | null;
  endsAt: number | null;
  // The whole rest (ms), for the running screen's gauge.
  lengthMs: number;
  start: (workoutId: string, seconds: number) => void;
  add: (seconds: number) => void;
  // Without an id, whatever rest runs; with one, only that session's.
  clear: (workoutId?: string) => void;
  // Mel, 2026-10-06 — a set's minuteur: its last 3 seconds (tick) and zero
  // (end) beep through RestTimerWatcher's players (one set for the app, not
  // one per set row).
  beeps: { kind: 'tick' | 'end'; n: number } | null;
  beep: (kind: 'tick' | 'end') => void;
}

// Mel, 2026-09-28 — the rest outlives the session screen: leaving it for
// another menu no longer loses the countdown, and RestTimerWatcher (mounted
// at the root) still beeps at the end, whatever screen is showing.
export const useRestTimerStore = create<RestTimerState>((set, get) => ({
  workoutId: null,
  endsAt: null,
  lengthMs: 0,
  beeps: null,
  beep: (kind) => set({ beeps: { kind, n: (get().beeps?.n ?? 0) + 1 } }),
  start: (workoutId, seconds) => set({ workoutId, endsAt: Date.now() + seconds * 1000, lengthMs: seconds * 1000 }),
  add: (seconds) => {
    const { endsAt, lengthMs } = get();
    // Mel, 2026-11-11: −15 s too, never before now.
    if (endsAt === null) return;
    const next = Math.max(Date.now(), endsAt + seconds * 1000);
    set({ endsAt: next, lengthMs: Math.max(0, lengthMs + next - endsAt) });
  },
  clear: (workoutId) => {
    if (workoutId === undefined || get().workoutId === workoutId) set({ workoutId: null, endsAt: null });
  },
}));
