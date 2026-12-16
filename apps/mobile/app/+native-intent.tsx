// Mel, 2026-10-12 — « Partager » → NEXUS: the share module may open the app
// on nexus://dataUrl=… ; the shared content is read by SharedToNexus (the
// root layout), so the router just lands on the app instead of « not found ».
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return path.includes('dataUrl=') ? '/' : path;
}
