# Story 31.1: The XP ledger, levels and the traveller

Status: review

Requirements: `../planning-artifacts/epics/epic-31-the-journey-xp-levels-adventure.md` — "Foundations" and
"Story 31.1" are the acceptance criteria; its "Decisions" are Mel's answers. Streaks (31.3), quests (31.4), the
adventure (31.5) and the refuge (31.6) are NOT part of this story.

## Design decisions (do not reopen)

- **Entity `XpEvent`**: id (uuid, generated on the phone), userId, `day` (local `YYYY-MM-DD`), `ring`
  (`terre|eau|feu|vent|vide`), `source` (string, e.g. `workout`), `sourceId`, `amount` (int), `proof`
  (`declared|backed|measured`), `rulesVersion` (int), `legacy` (bool: earned by the first backfill), timestamps.
  Unique on `(userId, source, sourceId)`. Synced like every other entity — find a recent generic-sync entity
  (Epic 26: habits, `HabitLog`) and mirror it through every layer: `packages/types/src/entities.ts`, Prisma model +
  migration (written, **not applied** to the real database), API sync route / plan, account deletion, restore, offline
  schema + migration (bump the version), model, local-tables, hydration, sync-executor. Tombstones as the others.
- **Pure rules in `packages/types/src/xp-rules.ts`** (exported from `index.ts`), tests in
  `apps/api/src/lib/xp-rules.test.ts`: `XP_RULES_VERSION = 1`; base XP per source and ring; proof multipliers
  (declared ×1, backed ×1.5, measured ×2, result rounded); daily cap per ring (120, applied to the day's events in
  order of creation, the part over the cap is not granted); level curve (a level costs `100 + 40 × level` XP,
  level 1 at 0 XP); `levelOf(xp)` → `{ level, into, needed }`; the **title** from the dominant ring (a short French
  table, a neutral one when no ring leads or under 100 XP). Starting values (Mel, to tune later): finished session 40
  (ring terre) · habit ticked 8 (terre) · lesson read 25 (eau) · quiz passed 40 (eau) · evening review 20 (vide) ·
  battle step 30 and battle won 200 (feu) — the last two only if the sources are already in the phone's database,
  otherwise leave them for 31.2 and say so.
- **Sources in this story**: finished sessions (measured when the watch's session or heart rate is attached, else
  declared; Dominant: do not re-read Health Connect here — use what the phone already stored), ticked habits,
  lessons read and quizzes passed (learning repo), the evening review. Find each in `apps/mobile/src/offline/`. Warm-up
  and stretch sections never earn XP on their own (they are part of the session).
- **`syncXp()` — the scanner** (`apps/mobile/src/offline/xp-repo.ts`): reads the sources, builds the events for days
  not yet covered, writes the missing ones, idempotent by `(source, sourceId)`; an event whose source was deleted is
  deleted (tombstone). Runs: after a sync, when the app returns to the foreground, right after a session is finished,
  and once at the first launch as the **backfill** over all history (`legacy = true`, shown as "Héritage"). It must
  never block the UI nor run twice at once.
- **Computed, not stored**: levels, ring levels, title and today's totals are derived from the events; nothing else is
  persisted.
- **UI** (French through `L()`, fr / en / es; sober, text and numbers; every tab's cards stay in `ArrangeableStack`):
  - Screen `app/voyageur.tsx` ("Le voyageur"): global level and XP to the next; one line per ring with its level and
    bar; the title; the last 30 gains as a list ("+40 · Séance · Terre · mesurée"); "Héritage" shown as one summed
    line, not 300 rows.
  - Entry points: a small tile on Accueil (level, title, today's XP) and a card at the top of the Voies tab.
  - A level up is one quiet sentence in the gains list and on the tile — no modal, no animation beyond the theme's.
  - The finished session's recap (30.5) shows "+40 XP · Terre" once the scanner has run (a line under the verdict).
- Local-first: nothing needs the PC. The API only stores and returns the events (like the others).

## Constraints

No command against the real database (migration SQL written, never applied; integration tests use the `_test` one), no
commit, `TextField` / `KeyboardModal` rules, mobile Prettier, README updated (a "Le voyageur" line), tests for the pure
rules and the API route, `pnpm typecheck`, lint, targeted tests. Rebuild `@nexus/types` (`pnpm --filter @nexus/types
build`) before running API tests that import it. Expo SDK 56 docs apply (`apps/mobile/AGENTS.md`). Do not run
`sync-guard` yourself (it is run afterwards); apply its checklist by hand instead and list what you wired.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`).

### Completion Notes

- Entity `XpEvent` wired like `EnergyRating` (the closest generic-sync entity: one row per natural key, a second id for
  the same key replaces the first). Migration `20261209120000_xp_event` is written by hand, **not applied** to the real
  database; the integration tests applied it to the `_test` one. Offline schema v35 (`xp_events`, new table).
- Rules in `packages/types/src/xp-rules.ts` (version 1, all starting values in that file), tests in
  `apps/api/src/lib/xp-rules.test.ts`. Titles are also in `i18n/{fr,en,es}/voyageur.ts` (the rules' own table is French
  and is the fallback).
- Scanner `apps/mobile/src/offline/xp-repo.ts` (`syncXp()`): never throws, one pass at a time (a call during a pass
  asks for another one). It is started (never awaited) at the start of every `runSync()`, after the pull (a scan that
  wrote something asks for one more sync), when the app returns to the foreground, in `finishWorkout` and in
  `markLessonRead`.
- Review fixes (second pass):
  - No scan before the PC's ledger has been pulled once (`xp.hydrated` in the phone's database, set by `hydrateLocal`
    when the `xp_event` table landed). The backfill (`legacy`) is the first scan over an empty ledger after that.
  - Full read of the history only on that first scan; afterwards (`xp.scannedDay`) only the sources dated from 14 days
    before the last scanned day (`date` for sessions, habit logs, examen; `updated_at` for tasks and battles).
  - An event is removed only when its source row was read and no longer counts (deleted, unticked, no longer won,
    no longer finished or without a done set). A row that is absent (outside the snapshot's 400 days, destroyed after
    its deletion was sent) never takes XP away. The "table holds rows" rule is gone.
  - The daily cap is worked out again, from scratch, for each (day, ring) a scan touches (`capDay` in xp-rules, by the
    time of the action, id as tie-break); amounts that change are updated.
  - Levels are ordered by write time; `today.levelReached` is a level reached by a gain written today.
  - Cap tab: `ArrangeableStack` got a `first` prop; `voyageur` arrives at the top of a saved layout.
  - API: a `delete` also removes the rows of the same `(source, sourceId)` (payload parsed leniently, `{}` accepted).
- Review fixes (third pass):
  - An action found again while its event is a deletion waiting to be sent (same day) revives that event
    (`deleted = false`, amount and proof worked out again) instead of creating a second id (`xpEntryPlan`, tested).
  - The API's delete-by-key only removes rows whose `updatedAt` is not after the operation's `clientTimestamp`;
    delete-by-id is unchanged. Integration test: create E1, push create E2 then delete E1 in one batch, E2 survives.
  - `legacy` only when `scannedDay === null` and the phone holds no event at all (tombstones counted).
  - The scanner waits for both pulls: the ledger (`hydrateLocal`) and the sessions (`hydrateTraining`, flag
    `xp.trainingHydrated`), so the first full scan sees the sessions.
  - Days with an event of unknown time: what is already granted stays; changed (upgraded, revived) and new actions
    share the rest under the cap, by time (`grantLate`, tested), so a ring never passes 120.
  - A pass that throws is caught inside the loop: the scanned day stays, a pass asked for meanwhile still runs.
- Decisions the story did not cover:
  - Battle steps (done tasks with a battle) and battle won are scanned too (the rules sentence allowed it when the
    sources are on the phone; the sources list did not mention them). Drop `battleCandidates()` to take them out.
  - A session earns only when it is finished (`ended_at` set) and has at least one completed set outside the warm-up
    and stretch sections. Measured = a watch session linked to it, or an average heart rate stored; else declared.
  - Every other source is `declared` in this story (proofs are 31.2). A quiz is passed from 60 % right.
  - A later better proof (the watch links after the session) raises the event's amount, still under the day's cap.
  - Events stored with the granted amount; an action over the cap is stored with 0 (so it is not granted again) and
    hidden from the gains list.
  - Lesson and quiz events are never removed with their source: `lesson_reads` is a queue the pull empties once sent.
    The history of lessons comes from the phone's lesson list (`readAt`), quizzes only from the queue.
  - Events earned under another `rulesVersion` (or an unknown source) keep their amount and spend the cap first.
  - When a touched day holds an event whose source is outside the scan's window (its time is unknown), the cap for that
    day is not reordered: new actions are only granted what is left after what is already granted.
  - `applyXpEvent` already runs inside the per-operation transaction `processSyncBatch` opens (like
    `applyEnergyRating`), so delete + upsert are atomic; no extra `$transaction` (it cannot nest on that client).
  - The snapshot of `xp_event` is the whole ledger (not 400 days), the Héritage being old.
  - The Accueil card `voyageur` is in the default layout for new phones and appended at the bottom of existing ones
    (not in the top list); on Cap it is the first card.
  - Level up: a sentence under the gain in the list, and on the tile/screen when reached today; no modal.
- The API must be updated and migrated before the app, or the events stay pending and are retried.
- `sync-guard` agent not spawned; its checklist was applied by hand (below).
- `pnpm lint`: one error that predates this story (`apps/api/src/services/energy-service.ts`, unused `DAY_MS`) plus a
  warning in `packages/types/src/note-sort.ts`; `check-ui-rules.mjs` passes when run alone.

#### Sync-guard checklist applied by hand

Prisma model + migration SQL (unique `(userId, source, sourceId)`, index `(userId, day)`, cascade on user) · `User`
relation · `@nexus/types` entity `XpEvent`, `SyncOperation.entityType`, `SyncSnapshotTable`, `SyncSnapshot.xp_event` ·
API `syncOperationSchema` enum, `SNAPSHOT_TABLES`, `GENERIC_ENTITY_TYPES`, `applyXpEvent` (Zod, owner check, delete,
natural-key replace), `buildSnapshot`, `sync-service` switch · account deletion (cascade; asserted in
`delete-account.test.ts`) · offline `LOCAL_TABLES_V35`, schema version 35, migration step, `XpEventModel`, `database.ts`,
`local-sync.ts` (`LocalTable`, TABLES entry with natural key, payload, fill), tombstones through `deleted` +
`pending_sync` · hydration (`hydrateLocal` covers every TABLES entry) · `useRefreshLocalOnSync` key `['xp']`.
No restore script change: the nightly dump covers every table. The phone's "Annuler" (`restore.ts`) does not apply (events
are never deleted by hand).

### Not verified

- Nothing was run on a device or emulator: the WatermelonDB migration 34 → 35, the scanner on real history (volume,
  duration of the backfill), the screens and the recap line are checked by typecheck and lint only.
- The mobile has no tests: the scanner has no automated test (its rules are tested in `xp-rules.test.ts`).
- Two-phone behaviour (the same action earned under two ids) is tested on the API only.
- Known gaps: an action older than 14 days that is edited late is read by no scan; a source destroyed (its deletion
  already sent) before a scan read it keeps its XP; if the training tables failed to pull while the ledger landed on a
  fresh phone with an empty server ledger, the first scan may mark a partial history legacy; a phone on an API that
  does not send `xp_event` never starts scanning. Scan performance on a real database was not measured.
- Lessons backfill depends on `lessonStore.readLessons()` holding read dates for the whole history.

### File List

- `packages/types/src/`: `xp-rules.ts` (new), `entities.ts`, `sync.ts`, `index.ts`
- `apps/api/`: `prisma/schema.prisma`, `prisma/migrations/20261209120000_xp_event/` (new), `src/schemas/sync-schema.ts`,
  `src/services/generic-sync.ts`, `src/services/sync-service.ts`, `src/lib/xp-rules.test.ts` (new, 15 tests),
  `tests/integration/routes/sync-generic-voie.test.ts`, `tests/integration/routes/delete-account.test.ts`
- `apps/mobile/`: `app/voyageur.tsx` (new), `app/_layout.tsx`, `app/(tabs)/voies.tsx`,
  `src/offline/{training-hydration,xp-repo.ts (new),models/XpEventModel.ts (new),schema,migrations,local-tables,database,local-sync,sync-executor,training-repo,learning-repo}.ts`, `src/components/ui/ArrangeableStack.tsx`,
  `src/hooks/{useTraveller.ts (new),useRefreshLocalOnSync.ts}`, `src/lib/xp-display.ts` (new),
  `src/components/accueil/{VoyageurTile.tsx (new),cards.tsx}`, `src/components/workouts/recap/{RecapXp.tsx (new),SessionRecap.tsx}`,
  `src/i18n/{fr,en,es}/{voyageur.ts (new),index.ts,accueil.ts}`
- `README.md`
