---
baseline_commit: de3381ca4817615c38247ccc9dee77c3170ba911
---

# Story 12.3: Mobile offline data layer and sync for training

Status: done

## Story

As Mel,
I want my sessions stored on my phone and synced later,
so that I can log a whole session at the gym with no connection.

## Acceptance Criteria

1. **Migration.** Given an installed app on schema v4, when it updates, then a v4→v5 WatermelonDB migration creates `exercises`, `workout_logs`, `workout_exercises`, `workout_sets` and drops `exercise_sets`, **without resetting or touching any other table's rows**; `ExerciseSetModel` is removed.
2. **Versioned local writes.** Every training record carries `pending_sync`, `sync_version` (int), `deleted` (tombstone) and `updated_at`. Every local change bumps `sync_version`, sets `pending_sync = true` and `updated_at = now` — including changes to a record that was already synced.
3. **Sync push.** `runSync` sends training records as operations with entity types `exercise`, `workout_log`, `workout_exercise`, `workout_set`, `idempotencyKey = "<id>:<sync_version>"`, `clientTimestamp = updated_at`, `operationType: 'delete'` for tombstones (`'create'` otherwise, server-side upsert). Within a sync run, upserts go parent-first (exercise → workout_log → workout_exercise → workout_set) and deletes child-first. On success an upsert is marked synced **only if its `sync_version` is unchanged since it was sent** (an edit made mid-sync stays pending); a delete destroys the local record permanently.
4. **Server apply.** `POST /api/v1/sync` accepts the 4 entity types:
   - upserts validate like the online routes (`exercise-schema`, `workout-schema`, `validateSetForTrackingType` against the exercise's tracking type, NFC/lower-case `nameKey`);
   - ownership is enforced by walking up to `WorkoutLog.userId` / `Exercise.userId` — another user's id → `FORBIDDEN`, same defense as today;
   - a missing parent (workout log / workout exercise / exercise) fails the op (`PARENT_NOT_FOUND`) so it is retried later;
   - `delete` on workout_log / workout_exercise / workout_set is idempotent (already gone = success) and owner-checked; `delete` on `exercise` is rejected (`EXERCISE_DELETE_NOT_SUPPORTED` — archive via upsert instead);
   - any child write or delete bumps the owning `WorkoutLog.updatedAt` so the web editor's CAS sees mobile changes;
   - last-write-wins per entity via the existing `isStale`/advisory-lock machinery; replaying a batch is idempotent.
5. **Fully offline session syncs in one pass.** A session created entirely offline (new custom exercise + log + exercises + sets, then some sets edited and one deleted) syncs with every op `success: true` in a single `/sync` request, and the server tree equals the local tree.
6. **Hydration (pull).** When online, after the push, `hydrateTraining()` pulls `GET /exercises?includeArchived=true` and `GET /workouts` into the local mirror: inserts/updates records that are not `pending_sync`, never overwrites a pending local record, and removes local **synced** records the server no longer has (e.g. deleted or re-created on the web).
7. **Repository API for the UI stories.** `apps/mobile/src/offline/training-repo.ts` exposes (no UI in this story): `listWorkouts`, `getWorkoutTree`, `createWorkout`, `repeatWorkout(fromId)` (same exercises + set values, all uncompleted), `addExercise`, `upsertSet`, `setCompleted`, `deleteSet`, `removeExercise`, `finishWorkout`, `deleteWorkout` (tombstones the log, destroys its local children), `listExercises`, `createExercise`, `previousPerformance(exerciseId, beforeDate)` (sets of the most recent other session containing it) — all local-only, each write triggering `runSync()`.
8. **System stays green.** API tests (new sync integration tests), all typechecks, lint. Mobile has no test runner (unchanged project constraint) — pure helpers are kept framework-free for later tests.

## Tasks / Subtasks

- [x] **T1 — Shared types + API sync schema** (AC 3, 4): add the 4 entity types to `packages/types/src/sync.ts` and `apps/api/src/schemas/sync-schema.ts`; rebuild types.
- [x] **T2 — Server sync handlers** (AC 4, 5): in `sync-service.ts` add `applyExercise`, `applyWorkoutLog`, `applyWorkoutExercise`, `applyWorkoutSet` and a delete branch for the 3 workout entities; parent `updatedAt` bump; `PARENT_NOT_FOUND` / `EXERCISE_DELETE_NOT_SUPPORTED` error codes via `errorCodeFor`.
- [x] **T3 — Server integration tests** (AC 4, 5) in `tests/integration/routes/sync.test.ts`: fully-offline session in one batch; edit via new version key applies, replay of an old key is a no-op; stale (older clientTimestamp) ignored; set violating tracking type rejected; child before parent in a *separate* earlier batch → PARENT_NOT_FOUND then success after parent; another user's parent → FORBIDDEN; deletes idempotent + cascade; exercise delete rejected; parent `updatedAt` bumped by a child write; offline exercise name clashing (case-insensitive) → EXERCISE_NAME_TAKEN.
- [x] **T4 — WatermelonDB schema v5 + migration + models** (AC 1, 2): tables + `ExerciseModel`, `WorkoutLogModel`, `WorkoutExerciseModel`, `WorkoutSetModel`; drop `exercise_sets` via `unsafeExecuteSql('DROP TABLE IF EXISTS exercise_sets;')`; remove `ExerciseSetModel` from `database.ts`.
- [x] **T5 — Sync executor** (AC 3): training tables in the push with versioned keys, delete ops, ordering, version-checked mark-synced; keep existing tables' behaviour byte-for-byte.
- [x] **T6 — Hydration** (AC 6): `src/offline/training-hydration.ts` + call after a successful push in `runSync` (and once on executor start when reachable).
- [x] **T7 — Repository** (AC 7): `src/offline/training-repo.ts`.
- [x] **T8 — Validate** (AC 8): `pnpm -r typecheck`, `pnpm --filter @nexus/api test`, `pnpm lint`.

### Review Findings

Code review 2026-09-23 (Blind Hunter + Edge Case Hunter + Acceptance Auditor, read-only subagents). 0 decision-needed (conflict policies chosen and documented below), 16 patch, 4 defer, 8 dismissed.

- [x] [Review][Patch] Hydration prepares updates/destroys outside the writer on a stale snapshot — a set checked off mid-pull is overwritten/marked synced, or the user write throws [training-hydration.ts]
- [x] [Review][Patch] "<id>:<version>" keys collide after reinstall / on a 2nd device (hydrated rows restart at 0) — edits silently answered from the ledger; use a random per-change `sync_key` [training-sync-plan.ts, models, training-repo.ts]
- [x] [Review][Patch] Server-side deletions (web DELETE, web full-tree PUT) strand pending phone children (PARENT_NOT_FOUND forever) or resurrect deleted rows — record TrainingTombstones; sync answers ENTITY_DELETED / PARENT_DELETED and the phone drops those rows [schema.prisma, workout-service.ts, training-sync.ts, sync-executor.ts]
- [x] [Review][Patch] Web full-tree PUT re-creates every entry/set id — accept optional ids and upsert/delete by id so web edits don't invalidate phone ids (12.7 will send them) [workout-schema.ts, workout-service.ts]
- [x] [Review][Patch] runSync hits the network offline (repo writes call it on every tap) → 'error' state during every gym session [sync-executor.ts]
- [x] [Review][Patch] Hydration never runs on a cold start with a saved session (T6 "once on executor start when reachable" missing) [sync-executor.ts]
- [x] [Review][Patch] Rows stranded forever by deterministic rejections: no client bounds (reps/rpe/duration/distance/weight/effort/name/note/restSeconds, endedAt ≥ startedAt), upsertSet can clear a completed set's primary metric [training-repo.ts]
- [x] [Review][Patch] Offline exercise whose name exists server-side blocks the whole session (EXERCISE_NAME_TAKEN forever + children PARENT_NOT_FOUND) — server auto-suffixes " (2)" instead [training-sync.ts]
- [x] [Review][Patch] applyTrainingSuccess on a record destroyed mid-flight (removeExercise/deleteWorkout) throws and aborts the whole mark-synced write [training-sync-plan.ts]
- [x] [Review][Patch] Failure replay applies to legacy entity types (re-runs voice-note file writes / queue enqueues) and reports the first attempt's error code; ledger delete not user-scoped — restrict replay to training types, refresh the stored error, scope by user [sync-service.ts]
- [x] [Review][Patch] Missing locks: sync trackingType change (no FOR UPDATE) and workout_exercise insert (no FOR SHARE) can interleave past EXERCISE_IN_USE [training-sync.ts]
- [x] [Review][Patch] previousPerformance returns planned/"Refaire" sets and later same-day sessions; must use the latest session with completed sets for that exercise, completed sets only [training-repo.ts]
- [x] [Review][Patch] nextPosition computed outside the writer and counting tombstones; upsertSet trusts the caller's entry id on update [training-repo.ts]
- [x] [Review][Patch] Exercise sync payload treats a missing `archived` as un-archive; a set moved between entries doesn't bump the old log; dead `isTrainingEntity`; errorCodeFor's legacy FORBIDDEN depends on the training list [training-sync*.ts, sync-service.ts]
- [x] [Review][Patch] Hydration may destroy synced exercises still referenced locally — exercises are never deleted server-side, exclude them; freeze the v5 table spec (a v6 column must not rewrite the v5 migration) [training-hydration.ts, training-tables.ts]
- [x] [Review][Patch] Prettier rewrapped ~350 unrelated legacy lines in sync-service.ts; AC5 test lacks the edit+delete-in-one-batch case; missing tests (child delete bumps parent, re-failure error code, foreign exercise under own log, idempotent log/entry delete, tombstone conflicts, id-preserving PUT) [sync-service.ts, sync-training.test.ts, workouts.test.ts]
- [x] [Review][Defer] Web changes an exercise's trackingType while the phone holds unsynced sets sanitized for the old type → INVALID_SET_FOR_EXERCISE until edited — rare, needs a UI to surface — deferred
- [x] [Review][Defer] Pure sync helpers live in modules importing the WatermelonDB `database` (future mobile unit tests would boot the adapter) — deferred until a mobile test runner exists
- [x] [Review][Defer] Legacy-only syncs now also pull the training mirror on every run (2 GETs) — single user, small payloads — deferred
- [x] [Review][Defer] Legacy entity types still can't retry a recorded failure (pre-existing; the mobile comment claiming they do is wrong) — out of Epic 12 scope — deferred

## Dev Notes

### Why this deviates from the existing offline pattern
Existing entities (notes, meals, weight…) are created offline, edited in place only while unsynced, and edited/deleted *online only* once synced; the push only sends `create`, and `idempotencyKey = record.id`. A workout is edited continuously (checking sets off, correcting reps, removing a set), possibly across a partial sync (Wi-Fi returning mid-session). Reusing `record.id` as the key after a first sync makes the server ledger treat every later edit as already applied — **silent data loss** (same bug class as the Epic 10 habit re-toggle fix, see `useHabits.ts` comments). Hence `sync_version` + `"<id>:<version>"` keys and tombstones — **for the 4 training tables only**; other tables are untouched.

### Local schema (v5)
```
exercises:         name, name_key, tracking_type, rest_seconds?, is_seeded, archived_at?(number), created_at, updated_at, pending_sync(idx), sync_version, deleted
workout_logs:      date(string YYYY-MM-DD, idx), name, started_at?, ended_at?, note?, perceived_effort?, created_at, updated_at, pending_sync(idx), sync_version, deleted
workout_exercises: workout_log_id(idx), exercise_id(idx), position, note?, created_at, updated_at, pending_sync(idx), sync_version, deleted
workout_sets:      workout_exercise_id(idx), position, reps?, weight_kg?, duration_sec?, distance_m?, elevation_m?, rpe?, completed_at?(number), created_at, updated_at, pending_sync(idx), sync_version, deleted
```
Timestamps are epoch ms numbers (WatermelonDB convention, see existing models). Reads must filter `deleted = false`.

### Sync payloads (server validates them)
- exercise: `{ name, trackingType, restSeconds, archived }`
- workout_log: `{ date, name, startedAt, endedAt, note, perceivedEffort }`
- workout_exercise: `{ workoutLogId, exerciseId, position, note }`
- workout_set: `{ workoutExerciseId, position, reps, weightKg, durationSec, distanceM, elevationM, rpe, completedAt }`
Dates ISO strings; unknown keys rejected (`.strict()`, same reasoning as the 12.1 review).

### Server rules
- Reuse `normalizeName`/`toNameKey` (export from `exercise-service.ts`), `validateSetForTrackingType`, and a `FOR SHARE` lock on the referenced Exercise when writing a set (pairs with `exercise-service.ts::update`'s `FOR UPDATE`, from the 12.1 review).
- Ownership: an existing row with this id owned by someone else → `FORBIDDEN` (reuse `assertNotOwnedByAnotherUser`); parent owned by someone else → `FORBIDDEN`; parent absent → `PARENT_NOT_FOUND`.
- Delete of a missing row → success (idempotent); the stale check still applies (a delete older than the last upsert is superseded, and vice versa).
- Parent bump: `workoutLog.update({ where: { id }, data: { updatedAt: new Date() } })` after child upsert/delete, inside the same advisory-locked transaction the sync loop already opens.

### Hydration rules
Push first, then pull. Upsert local rows from the server only when the local row is absent or `pending_sync = false`. After pulling, destroy local rows that are `pending_sync = false`, not in the server response, and (for sets/exercise entries) whose parent log was pulled — scoped per table. `GET /workouts` returns full trees (12.1), so one call hydrates logs, entries and sets.

### Previous story intelligence
- 12.1: tracking-type rules (`lib/workout-set-rules.ts`), `nameKey` uniqueness, CAS on `WorkoutLog.updatedAt`, `.strict()` schemas, offsets accepted on instants.
- 12.2: nothing mobile; `DashboardSummary.workouts` exists for 12.6.
- Integration tests: sign JWTs directly (`app.jwt.sign`), cleanup `workoutLog` → `exercise` → user.
- `apps/mobile/AGENTS.md`: read the Expo v56 docs before writing Expo-API code — this story uses none (WatermelonDB + existing `expo-crypto` `newId` only).

### Files being modified — preserve
- `sync-executor.ts`: 50-op chunking, `isSyncing`/`rerunRequested`, voice-note payload path, `markRecordSynced` for legacy tables, 'error' state on partial failure.
- `sync-service.ts`: advisory-lock transaction per op, idempotency ledger, `isStale`, `errorCodeFor`.
- `database.ts`: `OFFLINE_TABLES` order comment (people before mentions).
- `migrations.ts` / `schema.ts`: never edit past migration steps; add a `toVersion: 5` step.

### References
- [Source: _bmad-output/planning-artifacts/epics.md#Story 12.3]
- [Source: _bmad-output/planning-artifacts/architecture.md#Training domain (Epic 12), #Sync endpoint]
- [Source: apps/mobile/src/hooks/useHabits.ts — idempotencyKey reuse bug rationale]

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (claude-opus-5-5)

### Debug Log References

- Found a pre-existing ledger defect while wiring AC4's retry: `processSyncBatch` answered any repeated idempotencyKey from the ledger, *including recorded failures* — so the mobile comment "failed records stay pending and get retried on the next reconnect" was false; a transient failure was final. Fixed for all entity types: only a successful outcome short-circuits; a recorded failure is deleted inside the locked transaction and replayed (a re-failure rolls back that delete and returns the same failure). Covered by the PARENT_NOT_FOUND → retry test; the 11 legacy sync tests still pass.
- Prettier run inside `apps/mobile` applied the root (no-semicolon) config and rewrote existing files; re-formatted with explicit options that reproduce the mobile style byte-for-byte (saved as a memory).
- Self-review caught `upsertSet` wiping unspecified metrics on update (`{ reps: 8 }` would null the load) — sanitize now keeps only provided keys.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- Server: `services/training-sync.ts` (+ `schemas/training-sync-schema.ts`) handles exercise / workout_log / workout_exercise / workout_set upserts and deletes inside the existing advisory-locked sync transaction: ownership walk-up, PARENT_NOT_FOUND for not-yet-synced parents, exercise delete rejected (archive instead), NFC/lower-case nameKey (EXERCISE_NAME_TAKEN on clash), trackingType change blocked once used, sets validated against the FOR SHARE-locked exercise, every child write/delete bumps the parent WorkoutLog.updatedAt (web CAS sees mobile edits).
- Mobile: WatermelonDB v5 (`training-tables.ts` shared by schema + migration; `exercise_sets` dropped via `unsafeExecuteSql`, `ExerciseSetModel` removed), 4 models with `sync_version`/`deleted`; `training-sync-plan.ts` (versioned "<id>:<version>" keys, upserts parent-first, deletes child-first, version-checked mark-synced, tombstones destroyed on ack); `sync-executor.ts` appends training ops after the legacy ones and always pulls afterwards (`training-hydration.ts`: single batch, never overwrites pending rows, removes synced rows the server no longer has) — even when nothing was pushed; `training-repo.ts` exposes the local-first API for 12.4–12.6 (returns API-shaped `WorkoutLog` trees, filters set metrics per tracking type client-side and refuses to complete a set missing its primary metric, so no row can be stranded by a deterministic server rejection).
- Mobile runtime NOT verified (no emulator/device in this environment — standing project limitation): the v4→v5 migration and the push/pull loop must be exercised on Mel's phone before the UI stories build on them.
- Validation: all typechecks green, lint 0 errors, web 78/78, API 341/342 (known BullMQ `chat` flake).

### File List

- packages/types/src/sync.ts (modified)
- apps/api/src/schemas/sync-schema.ts (modified)
- apps/api/src/schemas/training-sync-schema.ts (new)
- apps/api/src/schemas/workout-schema.ts (modified — `instantSchema` exported)
- apps/api/src/services/exercise-service.ts (modified — `normalizeName` exported)
- apps/api/src/services/training-sync.ts (new)
- apps/api/src/lib/training-tombstones.ts (new, review patch)
- apps/api/src/services/workout-service.ts (modified, review patch — id-preserving tree PUT, tombstones on delete)
- apps/api/prisma/schema.prisma (modified, review patch — TrainingTombstone)
- apps/api/prisma/migrations/20260923140000_training_tombstone/migration.sql (new, review patch)
- apps/api/tests/integration/routes/workouts.test.ts (modified, review patch)
- apps/api/src/services/sync-service.ts (modified)
- apps/api/tests/integration/routes/sync-training.test.ts (new)
- apps/mobile/src/api/training.api.ts (new)
- apps/mobile/src/offline/database.ts (modified)
- apps/mobile/src/offline/migrations.ts (modified)
- apps/mobile/src/offline/schema.ts (modified)
- apps/mobile/src/offline/sync-executor.ts (modified)
- apps/mobile/src/offline/name-key.ts (new)
- apps/mobile/src/offline/training-tables.ts (new)
- apps/mobile/src/offline/training-sync-plan.ts (new)
- apps/mobile/src/offline/training-hydration.ts (new)
- apps/mobile/src/offline/training-repo.ts (new)
- apps/mobile/src/offline/models/ExerciseModel.ts (new)
- apps/mobile/src/offline/models/WorkoutLogModel.ts (new)
- apps/mobile/src/offline/models/WorkoutExerciseModel.ts (new)
- apps/mobile/src/offline/models/WorkoutSetModel.ts (new)
- apps/mobile/src/offline/models/ExerciseSetModel.ts (deleted)
- apps/mobile/src/store/sync.store.ts (modified, review patch — badge counts training rows)
- _bmad-output/planning-artifacts/architecture.md (modified, review patch)
- _bmad-output/implementation-artifacts/deferred-work.md (modified)
- _bmad-output/implementation-artifacts/sprint-status.yaml (modified)

## Change Log

- 2026-09-23 — Story 12.3 implemented: versioned training sync (server handlers + mobile push/pull), WatermelonDB v5, local-first training repository; sync ledger now replays recorded failures. Status → review.
- 2026-09-23 — Code review (3 read-only layers): 16 patches applied. Deliberate deviations from the original spec, documented here and in architecture.md: idempotency key = random per-change `sync_key` (not "<id>:<version>", which collided after reinstall/on a 2nd device); failure replay limited to training entities; new `TrainingTombstone` table + ENTITY_DELETED/PARENT_DELETED (server-side delete wins, phone drops the row); id-preserving full-tree PUT (`INVALID_TREE_ID` for foreign/tombstoned ids); offline name clash → "Name (2)" (EXERCISE_NAME_UNAVAILABLE after 20 tries) instead of EXERCISE_NAME_TAKEN; repo API signatures `upsertSet({ workoutExerciseId } | { setId }, values)` and `previousPerformance(exerciseId, currentWorkoutId)` (completed sets of the last session actually performed before the current one). Hydration runs inside one writer transaction and never prunes exercises; runSync is a no-op offline and also runs on executor start; client-side bounds mirror the server's. TOCTOU PUT-vs-DELETE test corrected to the right invariant (a successful DELETE always leaves the workout gone). API 350/351 (known BullMQ `chat` flake), web 78/78, typechecks green, lint 0 errors. Status → done. Mobile runtime still unverified on a device.
