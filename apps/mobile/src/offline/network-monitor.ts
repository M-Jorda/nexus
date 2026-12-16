import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useUiStore } from '../store/ui.store';
import { EDITION } from '../features';

type ConnectivityListener = () => void;
type ConnectivityChangeListener = (isConnected: boolean) => void;

const reconnectListeners = new Set<ConnectivityListener>();
const changeListeners = new Set<ConnectivityChangeListener>();
const deviceOnlineListeners = new Set<ConnectivityListener>();

// "Connected" means the PC answers, not just that the phone has a network:
// away from home on 4G the PC's LAN address is out of reach, and every
// request would otherwise hang until its timeout (Mel, 2026-09-26: the app
// must work without the PC). A light GET /health decides, re-checked on
// every network change, when NEXUS comes back to the foreground, and on a
// timer (often while unreachable, so coming home is noticed quickly).
const PROBE_TIMEOUT_MS = 3_000;
const RECHECK_UNREACHABLE_MS = 30_000;
const RECHECK_REACHABLE_MS = 120_000;

let deviceConnected = false;
let pcReachable = false;
let wasConnected: boolean | null = null;
let unsubscribeNetInfo: (() => void) | null = null;
let unsubscribeAppState: (() => void) | null = null;
let recheckTimer: ReturnType<typeof setTimeout> | null = null;
let probing: Promise<boolean> | null = null;

// Story 10.1 AC3: emits on each transition to connected — back from
// unreachable, and also the first probe after launch (unknown -> connected):
// the launch-time sync runs before that probe answers, finds the PC not yet
// known reachable and skips, so this is what sends the queue (dictations
// made away from the PC sat unsent all day after a cold start, 2026-09-27).
// sync-executor.ts subscribes to this to sync exactly once per return.
export function onReconnect(listener: ConnectivityListener): () => void {
  reconnectListeners.add(listener);
  return () => reconnectListeners.delete(listener);
}

// Every change, in either direction (the sync dot, React Query's online
// state).
export function onConnectivityChange(listener: ConnectivityChangeListener): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

// Mel, 2026-10-12 — the phone back on a network, the PC still away or not:
// what waited for a network (a note to sort with Gemini) can go now.
export function onDeviceOnline(listener: ConnectivityListener): () => void {
  deviceOnlineListeners.add(listener);
  return () => deviceOnlineListeners.delete(listener);
}

export function getIsConnected(): boolean {
  return wasConnected ?? false;
}

// The phone itself has a network (the PC may still be out of reach).
export function isDeviceOnline(): boolean {
  return deviceConnected;
}

// Checked and found out of reach (not merely "not checked yet").
export function isKnownUnreachable(): boolean {
  return wasConnected === false;
}

// The new state is stored before anyone hears of it: a reconnect listener
// runs runSync(), whose canReachPc() reads getIsConnected() — still the old
// `false` otherwise, so every return to the PC skipped its sync (Mel,
// 2026-10-06: a dictation stayed "En attente du PC" with the PC back).
function publish(): void {
  const isConnected = deviceConnected && pcReachable;
  const previous = wasConnected;
  wasConnected = isConnected;
  if (isConnected && previous !== true) {
    reconnectListeners.forEach((listener) => listener());
  }
  if (isConnected !== previous) {
    changeListeners.forEach((listener) => listener(isConnected));
  }
}

async function answers(base: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/health`, { signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// The active address first; out of reach, every other known one at once
// (Mel, 2026-09-30: the PC's address depends on where the phone is), and
// the first to answer becomes the active one.
async function probe(): Promise<boolean> {
  const { pcBaseUrl: active, pcBaseUrls, setPcBaseUrl } = useUiStore.getState();
  if (!deviceConnected) return false;
  if (active && (await answers(active))) return true;
  const others = pcBaseUrls.filter((url) => url !== active);
  if (others.length === 0) return false;
  const found = await new Promise<string | null>((resolve) => {
    let pending = others.length;
    for (const url of others) {
      void answers(url).then((ok) => {
        pending -= 1;
        if (ok) resolve(url);
        else if (pending === 0) resolve(null);
      });
    }
  });
  if (!found) return false;
  await setPcBaseUrl(found);
  return true;
}

// Re-checks the PC now (coalesced) and schedules the next check.
export function checkPc(): Promise<boolean> {
  if (!probing) {
    probing = probe()
      .then((ok) => {
        pcReachable = ok;
        publish();
        return ok;
      })
      .finally(() => {
        probing = null;
        if (recheckTimer) clearTimeout(recheckTimer);
        if (unsubscribeNetInfo) {
          recheckTimer = setTimeout(() => void checkPc(), pcReachable ? RECHECK_REACHABLE_MS : RECHECK_UNREACHABLE_MS);
        }
      });
  }
  return probing;
}

// A request that failed on the network: the PC may just have gone away.
export function reportNetworkFailure(): void {
  if (pcReachable) void checkPc();
}

export function startNetworkMonitor(): void {
  if (unsubscribeNetInfo) {
    return;
  }
  // The web demo has no PC: out of reach for good, everything on the
  // in-memory database.
  if (EDITION === 'demo') {
    wasConnected = null;
    publish();
    return;
  }
  const subscription = NetInfo.addEventListener((state) => {
    const before = deviceConnected;
    deviceConnected = state.isConnected ?? false;
    if (deviceConnected && !before) deviceOnlineListeners.forEach((listener) => listener());
    if (!deviceConnected) {
      pcReachable = false;
      publish();
    }
    void checkPc();
  });
  unsubscribeNetInfo = () => subscription();
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') void checkPc();
  });
  unsubscribeAppState = () => appState.remove();
  // The PC address is known only after the store hydrates (or is set in
  // Réglages): check again then.
  let lastBase = useUiStore.getState().pcBaseUrl;
  useUiStore.subscribe((state) => {
    if (state.pcBaseUrl !== lastBase) {
      lastBase = state.pcBaseUrl;
      void checkPc();
    }
  });
}

export function stopNetworkMonitor(): void {
  unsubscribeNetInfo?.();
  unsubscribeAppState?.();
  unsubscribeNetInfo = null;
  unsubscribeAppState = null;
  if (recheckTimer) clearTimeout(recheckTimer);
  recheckTimer = null;
  wasConnected = null;
}
