# Story 19.1: API — read the digest from the mailbox

Status: done

## Acceptance Criteria
1. Env NEXUS_DIGEST_IMAP_HOST (imap.gmail.com), _PORT (993), _USER, _PASSWORD (app password, secret), NEXUS_DIGEST_SENDER — passed through docker-compose, documented in .env.example; the feature is off (no connection at all) while USER/PASSWORD/SENDER are unset.
2. Every 30 min + at startup (maintenance queue, only when configured): INBOX opened **read-only** (EXAMINE), newest e-mail from the sender in the last 3 days, fetched by UID without flag changes; nothing is ever moved, flagged or deleted.
3. Parsed with mailparser; articles extracted (links with a real title, in order, deduplicated; unsubscribe / preferences / browser view / mailto / tracking excluded; HTML entities decoded; text fallback); one Digest per Message-ID with the Paris day.
4. GET /digest/today (today's or null); POST /digest/:id/keep { index } → a notion card "À lire (site) : url" (context work), once per article.
5. Tests: extractor on a realistic newsletter; IMAP mocked (read-only proven: no mutating call), real mailparser on a raw MIME message; routes on nexus_test.

## Dev Agent Record
### File List
- apps/api/src/lib/digest-parser.ts (+ test), src/services/digest-service.ts, src/routes/digest/index.ts, src/workers/maintenance-worker.ts, src/config/env.ts, src/app.ts
- apps/api/prisma/schema.prisma, prisma/migrations/20260925160000_digest/; package.json (imapflow, mailparser, @types/mailparser)
- infrastructure/docker-compose.yml, .env.example; packages/types (Digest, DigestArticle)
- apps/api/tests/integration/routes/digest.test.ts
### Completion Notes
- Mel didn't pick an access method: default taken, IMAP read-only with an app password (works with Gmail). Extraction is generic — to tune on a real e-mail once the .env lines are set.
- Full suite 454/454, live counts unchanged. Backup nexus-pre-digest-20260925-1340.dump (31 tables verified) → migrate deploy → api rebuilt.
