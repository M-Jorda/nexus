# Story 26.3: Mémoire — tasks, places, facts, cards

Status: done

Epic 26 (local-first). Engine from Story 26.1.

## Acceptance criteria
1. Tasks, places, facts and knowledge cards are mirrored on the phone and read/written there without the PC,
   in the API's order (open tasks by due day, none last, then time, none first, then newest; done tasks latest
   first; places by name; facts and cards newest first); a place's fact count is computed locally.
2. A task keeps its first doneAt while checked; a battle it can no longer point at is unlinked (the server's
   SetNull), never blocking the queue. A task has a real id at once: editable offline right after creation.
3. A fact belongs to one person or one place and is sent after them (children pass); a missing parent is
   PARENT_NOT_FOUND, retried. Deleting a place takes its facts.
4. Editing a card on the phone sends the form's fields only: the socle / person links the AI set stay.
5. Reminders are scheduled from the local tasks; after a dictation, the task the AI filed on the PC is pulled
   first.
6. Task writes queued by the previous version (React Query paused mutations) still resume after the update.

## Done
- API: `generic-sync.ts` handlers `task`, `place`, `fact`, `card` + snapshot tables (tasks: open and done within
  400 days); `toApiFact` exported. Tests: 3 more in `sync-generic.test.ts` (12).
- Phone: WatermelonDB v10 (`tasks`, `places`, `facts`, `cards`), four engine specs (facts in the children pass),
  `offline/memoire-repo.ts`; the Mémoire hooks of `useMemoire.ts` local (no longer disabled without the PC; the
  battle's optimistic patch kept, the `tmp-` guard and the paused-mutation keys dropped); `ReminderSync` reads
  local tasks after a pull; `FactSubject`/`CardFilter` moved to the repo; the places/facts/cards client removed,
  `tasks` kept for the old queued writes (`lib/query-client.ts`).
- Checks: full API suite 590/590, live counts unchanged; tsc + local Android bundle OK; API redeployed.
