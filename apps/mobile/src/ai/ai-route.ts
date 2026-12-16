import { getGeminiKey } from '../lib/secure-store';
import { canReachPc } from '../offline/can-reach-pc';
import { isDeviceOnline } from '../offline/network-monitor';
import { L } from '../i18n';

// Mel, 2026-10-05 — who answers an AI request from the phone:
// - the PC reachable: the server (Claude, Gemini standing in there);
// - the PC off but internet: Gemini, asked by the phone with Mel's key;
// - no network: nothing — the screen falls back to what works offline.

export type AiRoute = 'server' | 'gemini' | 'offline';

export const AI_BY: Record<AiRoute, string> = {
  get server() {
    return L().socle.aiAnswer.server;
  },
  get gemini() {
    return L().socle.aiAnswer.phone;
  },
  get offline() {
    return L().socle.aiAnswer.offline;
  },
};

export class AiOfflineError extends Error {
  constructor(readonly reason: 'no_network' | 'no_key') {
    super(reason === 'no_key' ? L().socle.aiAnswer.noKey : L().socle.aiAnswer.noNetwork);
    this.name = 'AiOfflineError';
  }
}

// Read once from the secure store, then kept in step by Réglages → IA.
let keyKnown: boolean | null = null;

export async function hasGeminiKey(): Promise<boolean> {
  if (keyKnown === null) keyKnown = Boolean(await getGeminiKey().catch(() => null));
  return keyKnown;
}

export function geminiKeyChanged(present: boolean): void {
  keyKnown = present;
}

export async function aiRoute(): Promise<AiRoute> {
  if (canReachPc()) return 'server';
  if (isDeviceOnline() && (await hasGeminiKey())) return 'gemini';
  return 'offline';
}

// The server first when reachable; Gemini when it isn't — or when the call
// to the PC fails on the way (switched off meanwhile). Says who answered.
export async function routed<T>(
  server: () => Promise<T>,
  gemini: (() => Promise<T>) | null,
): Promise<{ value: T; by: AiRoute }> {
  const route = await aiRoute();
  if (route === 'server') {
    try {
      return { value: await server(), by: 'server' };
    } catch (err) {
      if (!gemini || !isDeviceOnline() || !(await hasGeminiKey())) throw err;
    }
  } else if (route === 'offline') {
    throw new AiOfflineError(isDeviceOnline() ? 'no_key' : 'no_network');
  }
  if (!gemini) throw new Error(L().socle.gemini.needsPc);
  return { value: await gemini(), by: 'gemini' };
}
