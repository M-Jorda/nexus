import * as IntentLauncher from 'expo-intent-launcher';

// Mi Fitness (Xiaomi) only syncs the watch when it's opened; Zepp (Amazfit)
// as a fallback. Opening it is all NEXUS can do — no app can make another
// sync (see the story notes). Mel, 2026-10-08 — the beta: Samsung Health
// (Galaxy Watch), Garmin Connect and Fitbit too; the first one installed
// opens. Also listed in plugins/with-watch-app-queries.js (Android 11+).
const WATCH_APPS = [
  // Global build (Mel's phone) first, then the Chinese-market package.
  { label: 'Mi Fitness', packageName: 'com.mi.healthglobal' },
  { label: 'Mi Fitness', packageName: 'com.mi.health' },
  // Mel, 2026-11-30: the package on the Pixel 11 (Mi Fitness, newer build).
  { label: 'Mi Fitness', packageName: 'com.xiaomi.wearable' },
  { label: 'Samsung Health', packageName: 'com.sec.android.app.shealth' },
  { label: 'Garmin Connect', packageName: 'com.garmin.android.apps.connectmobile' },
  { label: 'Fitbit', packageName: 'com.fitbit.FitbitMobile' },
  { label: 'Zepp', packageName: 'com.huami.watch.hmwatchmanager' },
];

// The label of the app opened, or null when none is installed.
export function openWatchApp(): string | null {
  for (const app of WATCH_APPS) {
    try {
      IntentLauncher.openApplication(app.packageName);
      return app.label;
    } catch {
      // Not installed: try the next one.
    }
  }
  return null;
}
