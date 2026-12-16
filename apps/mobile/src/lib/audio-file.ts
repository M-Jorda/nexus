// `RecordingPresets.HIGH_QUALITY` is documented to produce `.m4a` on both
// iOS and Android, but deriving it from the actual recorded file's own URI
// — rather than hardcoding that assumption at every call site — means a
// future preset change (or a platform quirk) can't silently mislabel the
// audio sent to the server.
export function getAudioExtension(uri: string): string {
  return uri.match(/\.[a-zA-Z0-9]+$/)?.[0] ?? '.m4a';
}
