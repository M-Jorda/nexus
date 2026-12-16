import { randomUUID } from 'expo-crypto';

// Story 10.1 AC2: every offline record gets a client-generated UUID v4 — the
// same id round-trips to the server as the entity's real id once synced
// (matches every other entity in this app, which are UUIDs end to end).
// `expo-crypto`, not the bare `crypto` global — React Native/Hermes doesn't
// polyfill `crypto.randomUUID()` in this SDK.
export function newId(): string {
  return randomUUID();
}
