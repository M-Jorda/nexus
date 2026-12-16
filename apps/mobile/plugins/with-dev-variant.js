const fs = require('fs');
const path = require('path');
const { withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');

// Two apps side by side (Mel, 2026-09-26): the release build is "NEXUS"
// (the JS bundled in, works away from the PC) and the debug build is
// "NEXUS Dev" (`<package>.dev`, loads the JS from Metro) — installing one
// never replaces the other. android/ is generated: this runs on prebuild.

function withDevSuffix(config) {
  return withAppBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes('applicationIdSuffix ".dev"')) {
      mod.modResults.contents = mod.modResults.contents.replace(
        /buildTypes \{\n(\s*)debug \{\n/,
        (match, indent) => `${match}${indent}    applicationIdSuffix ".dev"\n`,
      );
    }
    return mod;
  });
}

function withDevName(config) {
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const values = path.join(mod.modRequest.platformProjectRoot, 'app/src/debug/res/values');
      fs.mkdirSync(values, { recursive: true });
      fs.writeFileSync(
        path.join(values, 'strings.xml'),
        '<resources>\n  <string name="app_name">NEXUS Dev</string>\n</resources>\n',
      );
      return mod;
    },
  ]);
}

module.exports = (config) => withDevName(withDevSuffix(config));
