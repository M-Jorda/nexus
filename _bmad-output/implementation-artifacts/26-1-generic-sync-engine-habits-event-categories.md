# Story 26.1: Generic sync engine + habits and event categories

Status: done

Epic 26 (local-first), sprint-change-proposal-2026-09-29-local-first.md.

## Acceptance criteria
1. **Engine (phone)** — a table declares its entity type, pass (`parents`: before the legacy create-only tables,
   `children`: after them), payload builder and snapshot filler. Each local change gets a fresh `sync_key` (the
   idempotency key) and deletes are tombstones (`deleted`), as training does; pushed in order, parents first,
   deletes children first. Pending rows are never overwritten by a pull.
2. **Engine (API)** — `GET /api/v1/sync/snapshot?tables=…` returns the user's rows of the requested tables; the
   phone replaces its synced rows with it (rows missing from the snapshot were deleted). Sync handlers for
   `habit`, `event_category`, `event_completion` (upsert by id, delete; ownership checked; parent missing →
   `PARENT_NOT_FOUND`, retried).
3. **Habits local** — habits and their logs (last 400 days) are mirrored; the habit screens (list, detail, form,
   check) read and write the local tables and work without the PC; streak and "done this period" are computed on
   the phone with the API's rule (`computeStreak`). Habit logs are matched by (habit, day) on pull, a pending local
   log winning.
4. **Event categories and manual completions local** — mirrored and editable offline; online, the calendar keeps
   the API range (automatic rules) with pending local toggles overlaid; offline it uses the local categories and
   completions (+ the automatic ones last loaded).
5. The Voie screens keep using the API (Story 26.4).

## Done
- API: `services/generic-sync.ts` (handlers habit / event_category / event_completion, `buildSnapshot`), `GET /sync/snapshot`, the three entity types in `sync-schema.ts` and `@nexus/types` (`SyncSnapshot`). Versioned (replayable) entity types = training + local-first + `habit_log` (its handler has no side effect outside the transaction). No migration: `TrainingTombstone` was not needed (snapshot pull).
- Phone: WatermelonDB v8 (`offline/local-tables.ts`: habits, event_categories, event_completions; `sync_key`/`deleted` on habit_logs), engine `offline/local-sync.ts` (plan, success, snapshot pull with natural keys), wired in `sync-executor.ts` (parents → legacy → children → training), `offline/habits-repo.ts`, `offline/calendar-repo.ts`, `lib/habit-streak.ts`, `hooks/useRefreshLocalOnSync.ts`; `useHabits.ts` and the calendar hooks local; `api/habits.api.ts` and the category/completion calls of `events.api.ts` removed (unused).
- Upgrade: habit logs already synced are replaced by the server's on the first pull; pending ones are sent under their id (the legacy key). Until the first pull after the update, the habit list is empty.
- Checks: tests `sync-generic.test.ts` (6); full API suite 584/584, live counts unchanged; streak parity phone/API 2000/2000 on random histories (daily, weekly, across year ends); tsc + local Android bundle OK. API redeployed.
