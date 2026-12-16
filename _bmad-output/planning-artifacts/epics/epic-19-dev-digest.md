# Epic 19: Dev digest

Started 2026-09-25. The digest arrives by e-mail from Mel's cloud scheduled task (OQ-4). Mel didn't pick an access method; default taken: **IMAP, read-only**, with an app password (works with Gmail and most providers) — three `.env` lines, the feature is off until they're set. Extraction is generic (links with a real title; unsubscribe / browser-view / tracking excluded), to be tuned on a real e-mail.

## Story 19.1: API — read the digest from the mailbox
Env NEXUS_DIGEST_IMAP_HOST (default imap.gmail.com), _PORT (993), _USER, _PASSWORD (app password, secret), NEXUS_DIGEST_SENDER; off when unset. Every 30 min (maintenance queue) + at startup: open INBOX **read-only** (nothing marked read, moved or deleted), newest message from the sender in the last 3 days, parse (mailparser), extract the articles (title, url, site), store a Digest once per message (Paris day). GET /digest/today (today's, or null), POST /digest/:id/keep { index } → a knowledge card (title, link) and the article marked kept. Tests: extractor on a realistic newsletter, service with IMAP mocked, routes on nexus_test.

## Story 19.2: Mobile — Dev digest tile on Accueil
Tile under "À revoir": today's articles (title, site), tap opens the phone's browser, "Garder" turns one into a card (then "Gardé"); every control a TalkBack action; hidden when there is no digest today.
