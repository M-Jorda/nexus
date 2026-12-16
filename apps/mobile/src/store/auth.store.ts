import { create } from 'zustand';

interface AuthUser {
  id: string;
  email: string;
}

interface AuthState {
  accessToken: string | null;
  // Logged in, even while the PC is out of reach and no access token could
  // be fetched yet (the refresh token is kept; the next request refreshes).
  signedIn: boolean;
  user: AuthUser | null;
  setSession: (accessToken: string, user: AuthUser) => void;
  clearSession: () => void;
}

// A request that never reached the PC (no answer at all) — not a refusal.
export function isUnreachable(error: unknown): boolean {
  const e = error as { isAxiosError?: boolean; response?: unknown } | null;
  return Boolean(e?.isAxiosError) && !e?.response;
}

// In-memory only — never persisted. Re-acquired from the refresh token
// (SecureStore) on every cold start via the root layout's rehydration step.
export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  signedIn: false,
  user: null,
  setSession: (accessToken, user) => set({ accessToken, user, signedIn: true }),
  clearSession: () => set({ accessToken: null, user: null, signedIn: false }),
}));
