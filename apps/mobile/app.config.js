// Mel, 2026-11-07 — app.json as is; only the web demo (EXPO_PUBLIC_NEXUS_EDITION=demo,
// `pnpm demo:web`) is served under a sub-path of a website: /nexus
// (NEXUS_DEMO_BASE to change it). The phone's builds are untouched.
module.exports = ({ config }) =>
  process.env.EXPO_PUBLIC_NEXUS_EDITION === 'demo'
    ? { ...config, experiments: { ...config.experiments, baseUrl: process.env.NEXUS_DEMO_BASE ?? '/nexus' } }
    : config;
