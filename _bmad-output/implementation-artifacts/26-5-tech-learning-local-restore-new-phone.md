# Story 26.5: Tech learning and restore on a new phone

Status: done

Epic 26 (local-first).

## Findings
- The lessons, the library and the glossary were already readable away from the PC (lib/lesson-store.ts keeps
  every lesson that reaches the phone and downloads the missing ones). What the PC still owned: "J'ai lu".
- The lessons, the evening screen, the quiz and the topics are written by the AI on the PC (Gemini), and the quiz's
  open questions are graded by it: they stay PC-made (Epic 28 queues the AI).
- The proposal's inventory called notes, dreams, meals, events, people, mentions and weigh-ins "local-first":
  they are written offline, but read from the PC first. Story 26.6 (added) moves their reading to the phone —
  without it a new phone would not show them offline.

## Acceptance criteria
1. A lesson marked read away from the PC shows read at once (the copies kept on the phone) and is queued; the PC
   records the first read and moves its concept on (as markRead). A lesson read here and not sent yet reads as
   read whatever the PC's copy says.
2. The snapshot pull after a push is spaced (15 s) — a burst of writes no longer pulls every table each time —
   and forced after a (re)connection or a sign-in: the first sync of a new phone restores every local-first
   table (and the training history).

## Done
- API: `lesson_read` handler (written on the sync's transaction client: markRead's own $transaction isn't
  available there), snapshot always empty (a queue). Tests: 2 more (18), incl. a learning whose note is already
  sorted (linkLearning on the transaction client).
- Phone: WatermelonDB v12 (`lesson_reads`), engine spec, `offline/learning-repo.ts`, pending reads overlaid in
  `useLearning`; `learningApi.markRead` removed; `sync-executor.ts` spaces the local pull (forced on reconnect
  and sign-in).
- Checks: full API suite 596/596, live counts unchanged; tsc + local Android bundle OK; API redeployed.
