import { create } from 'zustand';
import * as secureStore from '../lib/secure-store';

interface UiState {
  // The address in use: the one that answered last (network-monitor.ts).
  pcBaseUrl: string | null;
  // Every known address of the PC, tried in turn when the active one is out
  // of reach (Mel, 2026-09-30: home Wi-Fi, Tailscale…).
  pcBaseUrls: string[];
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setPcBaseUrl: (url: string) => Promise<void>;
  setPcBaseUrls: (urls: string[]) => Promise<void>;
}

// pcBaseUrl is persisted to expo-secure-store (see Dev Notes: no
// @react-native-async-storage/async-storage dependency for a single string —
// expo-secure-store is already installed). Zustand itself is synchronous, so
// this starts null and must be hydrated once, asynchronously, on boot.
// Mel, 2026-10-10: an address (« 100.64.0.1:3001 ») typed without its scheme made no
// request at all — http:// is added when missing (stored ones too).
const withScheme = (url: string): string => (/^https?:\/\//i.test(url) ? url : `http://${url}`);

// Mel, 2026-11-04 (NEXUS Alpha): the server written in the APK when it is
// built (EXPO_PUBLIC_NEXUS_SERVER, addresses separated by commas), used while
// the phone has none of its own — a tester has nothing to set up.
const BUILT_IN: string[] = String(process.env.EXPO_PUBLIC_NEXUS_SERVER ?? '')
  .split(',')
  .map((url: string) => url.trim().replace(/\/+$/, ''))
  .filter(Boolean)
  .map(withScheme);

export const useUiStore = create<UiState>((set, get) => ({
  pcBaseUrl: null,
  pcBaseUrls: [],
  hydrated: false,
  hydrate: async () => {
    const url = await secureStore.getPcBaseUrl();
    const stored = await secureStore.getPcBaseUrls();
    // Before the list existed, the single address was the list.
    const urls = (stored.length > 0 ? stored : url ? [url] : []).map(withScheme);
    if (urls.length === 0 && BUILT_IN.length > 0) {
      set({ pcBaseUrl: BUILT_IN[0]!, pcBaseUrls: BUILT_IN, hydrated: true });
      return;
    }
    set({ pcBaseUrl: url ? withScheme(url) : null, pcBaseUrls: urls, hydrated: true });
  },
  setPcBaseUrl: async (url: string) => {
    await secureStore.setPcBaseUrl(url);
    set({ pcBaseUrl: url });
  },
  // The active address stays when still listed, else the first one.
  setPcBaseUrls: async (urls: string[]) => {
    const clean = [
      ...new Set(
        urls
          .map((url) => url.trim().replace(/\/+$/, ''))
          .filter(Boolean)
          .map(withScheme),
      ),
    ];
    await secureStore.setPcBaseUrls(clean);
    set({ pcBaseUrls: clean });
    const active = get().pcBaseUrl;
    if (clean.length > 0 && (!active || !clean.includes(active))) {
      await get().setPcBaseUrl(clean[0]!);
    }
  },
}));
