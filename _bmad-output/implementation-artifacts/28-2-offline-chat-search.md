# Story 28.2: Offline chat and search

Status: done

Epic 28 (local-first — AI as a queue).

## Acceptance criteria
1. Search works away from the PC: every word of the query in a note, or a dream's title and story (accents and
   case aside), newest first, with a snippet whose matched words are wrapped as the PC's search does
   (SearchResult.snippet) — the screen is unchanged. With the PC, its full-text search; if it fails, the phone's.
2. The chat says it needs the PC (home Wi-Fi or Tailscale) and that search works without it.

## Done
- `lib/search-snippet.ts` (fold, snippet — checked on accents, case, emoji, the window), `notes-repo.ts::
  searchLocally`, `useSearch` falls back to it; ChatPane's text. tsc + local Android bundle OK.
