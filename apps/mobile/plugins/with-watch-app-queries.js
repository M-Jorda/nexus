// Android 11+ package visibility: without a <queries> entry, NEXUS can't see
// (and so can't open) the watch apps — used by the "Ouvrir Mi Fitness"
// button (Données santé), since Mi Fitness only syncs the watch when opened.
const { withAndroidManifest } = require('@expo/config-plugins');

// Mi Fitness: com.mi.healthglobal (global build, Mel's phone) or com.mi.health;
// then Samsung Health, Garmin Connect, Fitbit, Zepp (src/lib/watch-app.ts).
const WATCH_APPS = [
  'com.mi.healthglobal',
  'com.mi.health',
  'com.xiaomi.wearable',
  'com.sec.android.app.shealth',
  'com.garmin.android.apps.connectmobile',
  'com.fitbit.FitbitMobile',
  'com.huami.watch.hmwatchmanager',
];

module.exports = function withWatchAppQueries(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    manifest.queries = manifest.queries ?? [{}];
    const queries = manifest.queries[0];
    queries.package = queries.package ?? [];
    for (const name of WATCH_APPS) {
      if (!queries.package.some((entry) => entry.$['android:name'] === name)) {
        queries.package.push({ $: { 'android:name': name } });
      }
    }
    return mod;
  });
};
