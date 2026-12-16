import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';

// Mel, 2026-10-12 — « Partager » → NEXUS from any app: a PDF or a photo (a
// ticket, a contract) opens the assistant with the file joined, as its 📎
// does; a text or a link, written in its message. Logged in only.
export function SharedToNexus() {
  const router = useRouter();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();

  useEffect(() => {
    if (!hasShareIntent) return;
    const file = shareIntent.files?.[0];
    if (file) {
      router.push({
        pathname: '/assistant',
        params: {
          sharedPath: file.path,
          sharedName: file.fileName,
          sharedType: file.mimeType,
          sharedSize: String(file.size ?? 0),
          from: 'share',
        },
      });
    } else if (shareIntent.text) {
      router.push({ pathname: '/assistant', params: { sharedText: shareIntent.text, from: 'share' } });
    }
    resetShareIntent();
  }, [hasShareIntent]);

  return null;
}
