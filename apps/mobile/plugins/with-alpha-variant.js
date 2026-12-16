const fs = require('fs');
const path = require('path');
const { withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');

// A third app beside NEXUS and NEXUS Dev (Mel, 2026-11-04: « j'aurais donc 3
// applications ? NEXUS, dev et Alpha ? »): the `alpha` build is "NEXUS Alpha"
// (`<package>.alpha`, the JS bundled in, signed with the release key), so it
// never replaces NEXUS. Built with
//   EXPO_PUBLIC_NEXUS_EDITION=alpha ./gradlew assembleAlpha
// and Gradle refuses an Alpha APK without the alpha edition, or a NEXUS one
// with it. android/ is generated: this runs on prebuild.

const MARKER = 'NEXUS Alpha build type';

const BUILD_TYPE = `
// ${MARKER} (plugins/with-alpha-variant.js)
android {
    buildTypes {
        alpha {
            initWith release
            applicationIdSuffix ".alpha"
            matchingFallbacks = ['release']
        }
    }
}

gradle.taskGraph.whenReady { graph ->
    def alphaEdition = System.getenv('EXPO_PUBLIC_NEXUS_EDITION') == 'alpha'
    // Only the tasks that make an APK: Android adds preAlphaBuild to every build.
    def tasks = graph.allTasks.findAll { it.project == project }*.name.findAll { it ==~ /(assemble|bundle|install|package).*/ }
    if (!alphaEdition && tasks.any { it.contains('Alpha') }) {
        throw new GradleException("NEXUS Alpha: set EXPO_PUBLIC_NEXUS_EDITION=alpha")
    }
    if (alphaEdition && tasks.any { it.contains('Release') }) {
        throw new GradleException("NEXUS: EXPO_PUBLIC_NEXUS_EDITION=alpha would put the Alpha in NEXUS — use assembleAlpha")
    }
    if (!project.hasProperty('NEXUS_UPLOAD_STORE_FILE') && tasks.any { it.contains('Alpha') }) {
        throw new GradleException("NEXUS Alpha: no release key — set NEXUS_UPLOAD_* in ~/.gradle/gradle.properties")
    }
}
`;

function withAlphaBuildType(config) {
  return withAppBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes(MARKER)) mod.modResults.contents += BUILD_TYPE;
    return mod;
  });
}

// Its name (its dictation shortcuts: with-dictation-shortcuts.js).
function withAlphaResources(config) {
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const root = path.join(mod.modRequest.platformProjectRoot, 'app/src');
      const values = path.join(root, 'alpha/res/values');
      fs.mkdirSync(values, { recursive: true });
      fs.writeFileSync(
        path.join(values, 'strings.xml'),
        '<resources>\n  <string name="app_name">NEXUS Alpha</string>\n</resources>\n',
      );
      return mod;
    },
  ]);
}

module.exports = (config) => withAlphaResources(withAlphaBuildType(config));
