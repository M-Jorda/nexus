// Expo's own Metro config, with one change.
// Mel, 2026-11-04 — the edition (EXPO_PUBLIC_NEXUS_EDITION, src/features)
// is written into the code when it is bundled, and Metro's cache didn't know
// it: an alpha bundle came out « full » (and the next full one could have come
// out « alpha »). The edition is now part of the cache key.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Same for the built-in server (store/ui.store.ts), the feedback address
// (lib/feedback.ts) and the build number of « Mise à jour disponible » (EXPO_PUBLIC_NEXUS_BUILD,
// src/lib/app-update.ts): an APK with an old number would offer itself again.
// Unset with Metro in dev, so the dev cache is untouched.
config.cacheVersion = `${config.cacheVersion ?? ''}|edition:${process.env.EXPO_PUBLIC_NEXUS_EDITION === 'alpha' ? 'alpha' : 'full'}|build:${process.env.EXPO_PUBLIC_NEXUS_BUILD ?? ''}|server:${process.env.EXPO_PUBLIC_NEXUS_SERVER ?? ''}|feedback:${process.env.EXPO_PUBLIC_FEEDBACK_EMAIL ?? ''}`;

module.exports = config;
