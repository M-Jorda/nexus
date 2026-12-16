const { withAppBuildGradle } = require('expo/config-plugins');

// Mel, 2026-10-08 — the beta: NEXUS (the release build) is signed with its
// own key, never the debug one (an APK signed with the debug key can't be
// updated by one signed with the real key). The key and its passwords live
// outside the repo, in ~/.gradle/gradle.properties (NEXUS_UPLOAD_*; see
// ~/.nexus/signing/LISEZMOI.txt). Without them the release build fails
// instead of falling back to the debug key. NEXUS Dev keeps the debug key.
// android/ is generated: this runs on prebuild.

const MARKER = 'NEXUS_UPLOAD_STORE_FILE';

const RELEASE_CONFIG = `
        release {
            if (project.hasProperty('${MARKER}')) {
                storeFile file(${MARKER})
                storePassword NEXUS_UPLOAD_STORE_PASSWORD
                keyAlias NEXUS_UPLOAD_KEY_ALIAS
                keyPassword NEXUS_UPLOAD_KEY_PASSWORD
            }
        }`;

// Checked only when a release task runs: NEXUS Dev builds without the key.
const RELEASE_CHECK = `
gradle.taskGraph.whenReady { graph ->
    if (!project.hasProperty('${MARKER}') && graph.allTasks.any { it.name.contains('Release') }) {
        throw new GradleException("NEXUS: no release key — set NEXUS_UPLOAD_* in ~/.gradle/gradle.properties (see ~/.nexus/signing/LISEZMOI.txt)")
    }
}
`;

module.exports = (config) =>
  withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents;
    if (contents.includes(MARKER)) return mod;
    // The release signing config, next to the debug one…
    contents = contents.replace(/signingConfigs \{\n(\s*debug \{[^}]*\})/, (match) => `${match}${RELEASE_CONFIG}`);
    // …and the release build type signed with it.
    contents = contents.replace(
      /(release \{\n(?:\s*\/\/[^\n]*\n)*\s*signingConfig )signingConfigs\.debug/,
      '$1signingConfigs.release',
    );
    mod.modResults.contents = `${contents}${RELEASE_CHECK}`;
    return mod;
  });
