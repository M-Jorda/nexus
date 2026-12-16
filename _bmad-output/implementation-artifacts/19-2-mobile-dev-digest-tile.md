# Story 19.2: Mobile — Dev digest tile on Accueil

Status: done

## Acceptance Criteria
1. Tile "Dev digest" under "À revoir": today's articles (title, site); tap opens the phone's browser; "Garder" → a knowledge card, then "Gardé".
2. Every control also a TalkBack action (Lire / Garder); hidden when there is no digest today; refreshed with Accueil's pull-to-refresh.

## Dev Agent Record
### File List
- apps/mobile/src/components/accueil/DigestTile.tsx, app/(tabs)/index.tsx, src/api/memoire.api.ts, src/hooks/useMemoire.ts
### Completion Notes
- Typecheck, lint, Metro bundle OK. JS only — no install. Shows up once Mel fills the digest lines in .env and the first e-mail is read (≤ 30 min).
