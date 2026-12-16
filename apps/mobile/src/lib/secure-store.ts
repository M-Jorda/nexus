import * as SecureStore from 'expo-secure-store';

const REFRESH_TOKEN_KEY = 'nexus_refresh_token';
const PC_BASE_URL_KEY = 'nexus_pc_base_url';

export async function getRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

export async function setRefreshToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token);
}

export async function clearRefreshToken(): Promise<void> {
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
}

export async function getPcBaseUrl(): Promise<string | null> {
  return SecureStore.getItemAsync(PC_BASE_URL_KEY);
}

export async function setPcBaseUrl(url: string): Promise<void> {
  await SecureStore.setItemAsync(PC_BASE_URL_KEY, url);
}

// Mel, 2026-09-30: the PC's addresses (home Wi-Fi, Tailscale…), one of which
// answers depending on where the phone is; a JSON array.
const PC_BASE_URLS_KEY = 'nexus_pc_base_urls';

export async function getPcBaseUrls(): Promise<string[]> {
  try {
    const parsed: unknown = JSON.parse((await SecureStore.getItemAsync(PC_BASE_URLS_KEY)) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((url): url is string => typeof url === 'string') : [];
  } catch {
    return [];
  }
}

export async function setPcBaseUrls(urls: string[]): Promise<void> {
  await SecureStore.setItemAsync(PC_BASE_URLS_KEY, JSON.stringify(urls));
}

// Mel, 2026-09-27: the Accueil cards and their order (a small JSON string).
const ACCUEIL_LAYOUT_KEY = 'nexus_accueil_layout';

export async function getAccueilLayout(): Promise<string | null> {
  return SecureStore.getItemAsync(ACCUEIL_LAYOUT_KEY);
}

export async function setAccueilLayout(json: string): Promise<void> {
  await SecureStore.setItemAsync(ACCUEIL_LAYOUT_KEY, json);
}

// Mel, 2026-10-05: Mel's Gemini key, typed once in Réglages → IA — the phone
// asks Gemini itself when the PC is off (never shipped in the app).
const GEMINI_KEY = 'nexus_gemini_api_key';

export async function getGeminiKey(): Promise<string | null> {
  return SecureStore.getItemAsync(GEMINI_KEY);
}

export async function setGeminiKey(key: string): Promise<void> {
  await SecureStore.setItemAsync(GEMINI_KEY, key);
}

export async function clearGeminiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(GEMINI_KEY);
}
