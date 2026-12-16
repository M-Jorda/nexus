import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Digest } from '@nexus/types';
import {
  DigestRelayError,
  getRelayUrl,
  keepArticle,
  markRead,
  setRelayUrl,
  storedDigests,
  syncDigests,
} from '../offline/digest-store';

// Mel, 2026-11-11 — the dev digest, fetched by the phone itself (no PC).
export const DIGEST_KEY = ['digest'] as const;
const STALE_MS = 30 * 60_000;

export interface DigestState {
  digests: Digest[];
  linked: boolean;
  // Why the relay didn't answer this time (the digests kept still shown).
  error: DigestRelayError['kind'] | null;
}

async function load(): Promise<DigestState> {
  const linked = !!(await getRelayUrl());
  try {
    return { digests: await syncDigests(), linked, error: null };
  } catch (err) {
    return {
      digests: await storedDigests(),
      linked,
      error: err instanceof DigestRelayError ? err.kind : 'unreachable',
    };
  }
}

export function useDigests() {
  return useQuery({ queryKey: DIGEST_KEY, queryFn: load, staleTime: STALE_MS });
}

export function useDigestActions() {
  const queryClient = useQueryClient();
  const show = (digests: Digest[]) =>
    queryClient.setQueryData<DigestState>(DIGEST_KEY, (state) => (state ? { ...state, digests } : state));
  const patch = (id: string, index: number, change: Partial<Digest['articles'][number]>) =>
    queryClient.setQueryData<DigestState>(DIGEST_KEY, (state) =>
      state
        ? {
            ...state,
            digests: state.digests.map((digest) =>
              digest.id === id
                ? {
                    ...digest,
                    articles: digest.articles.map((article, i) => (i === index ? { ...article, ...change } : article)),
                  }
                : digest,
            ),
          }
        : state,
    );
  return {
    markRead: (id: string, index: number) => {
      patch(id, index, { readAt: new Date().toISOString() });
      void markRead(id, index).then(show);
    },
    keep: (id: string, index: number) => {
      patch(id, index, { keptCardId: 'pending' });
      void keepArticle(id, index).then(show);
    },
    link: async (url: string | null) => {
      await setRelayUrl(url);
      await queryClient.invalidateQueries({ queryKey: DIGEST_KEY });
    },
  };
}
