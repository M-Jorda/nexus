# Story 26.6: The legacy tables read on the phone

Status: done

Epic 26 (local-first). Added 2026-09-30 by Story 26.5's finding.

## Acceptance criteria
1. Notes, dreams, meals, calendar events, people, mentions and weigh-ins join the engine (per-change keys,
   tombstones, snapshot pull) and are read, written, edited and deleted on the phone; the legacy create-only
   loop of sync-executor.ts is gone.
2. The server handles their deletes as the online routes do (a note or dream's graph node; a scale weigh-in is
   hidden, not deleted; a person takes its mentions and facts; an event its checks).
3. Nothing is lost at the update: the rows already on the phone keep their id as their key (the one the legacy
   loop sent them under), `updated_at` 0 on old rows reads as "no date".
4. A voice note keeps its path: its audio travels with it and the local file is dropped once acknowledged; a
   dictation uploaded straight to the PC shows at once; a note waiting for its transcript is re-read from the PC
   one by one; the dictation screen still waits for the AI's filing on the PC.
5. The calendar widget and the reminders read the phone's events (offline ones too, deleted ones not).

## Done (three commits)
- 1/3 `1b052f8` — people (birthday kept when absent), mentions (both ends must exist, duplicates checked first:
  a failed insert would abort the sync's transaction), weigh-ins; WatermelonDB v13 for the seven tables
  (checked: 28 tables, no duplicate column, migrations v8→v13 equal to the final schema); async payloads and an
  after-success step in the engine; the birthday import no longer needs the PC.
- 2/3 `1f6acd2` — notes (voice notes included) and dreams; their handlers stay non-replayable (file write and
  queued jobs outside the transaction).
- 3/3 — meals and events move to generic-sync.ts (replayable), snapshot tables for both (meals: 400 days); the
  legacy loop, `OFFLINE_TABLES` and `unsyncedChanges` removed; the widget and the reminders read local events.
- Checks: sync-generic 25, full API suite 603/603, live counts unchanged; tsc + local Android bundle OK; API
  redeployed.

## Still from the PC (Epics 27–28)
Aggregates and AI: the energy estimate and the nutrition summary, the calendar's automatic checks, birthdays
and battle marks on the range, the Terre/Vent/Vide figures, search, chat, the dictation's filing.
