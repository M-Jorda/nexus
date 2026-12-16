---
baseline_commit: 5d3dcb3490deb051747c06736699bfdbab6ef0e5
---

# Story 12.1: Training domain — Prisma models, exercise catalog, workout API

Status: done

## Story

As Mel,
I want a real training data model with an exercise catalog,
so that every set I perform is stored individually and the same exercise is always the same exercise.

## Acceptance Criteria

1. **Migration.** Given the migration runs (after `infrastructure/scripts/backup.sh` has been run), when applied, then `ExerciseSet` is dropped; `Exercise`, `WorkoutExercise`, `WorkoutSet` are created; `WorkoutLog` gains `startedAt`, `endedAt`, `note`, `perceivedEffort`. No other table is touched.
2. **Lazy, idempotent catalog seed.** Given `GET /api/v1/exercises` for a user who has never been seeded, when it returns, then the seed catalog (see Dev Notes, ~50 exercises, French names, each with a `trackingType`) is created and returned sorted by name; calling it again (or concurrently) creates no duplicates; a user who renamed or archived a seeded exercise is **not** re-seeded with the original.
3. **Exercise CRUD.** `POST /api/v1/exercises` creates a custom exercise; a name already in the user's catalog (case-insensitive) → `409 EXERCISE_NAME_TAKEN`. `PUT /api/v1/exercises/:id` updates `name`, `restSeconds`, `archived`, and `trackingType` — the latter only while the exercise is unused by any workout (`409 EXERCISE_IN_USE` otherwise). Archived exercises are excluded from `GET /exercises` unless `?includeArchived=true`. There is no DELETE route (archive only). Another user's exercise → `404 EXERCISE_NOT_FOUND`.
4. **Workout create/list/get/delete.** `POST /api/v1/workouts` `{ date, name, startedAt? }` returns the full tree with `exercises: []`. `GET /api/v1/workouts` returns the user's workouts, date desc, each with its full tree. `GET /:id` returns the full tree; `DELETE /:id` cascades to exercises and sets. Ownership rules unchanged (another user's workout → 404).
5. **Full-tree PUT with CAS.** Given `PUT /api/v1/workouts/:id` with any of `name`, `date`, `startedAt`, `endedAt`, `note`, `perceivedEffort`, and/or `exercises: [{ exerciseId, note?, sets: [{ reps?, weightKg?, durationSec?, distanceM?, elevationM?, rpe?, completedAt? }] }]` plus `expectedUpdatedAt`, when saved, then the tree is replaced atomically (positions = array order), returned by `GET /:id`, and a stale `expectedUpdatedAt` yields `409 WORKOUT_CONFLICT` with nothing written.
6. **Per-tracking-type validation.** Given a set whose fields don't match its exercise's `trackingType` (e.g. `distanceM` on a WEIGHT_REPS exercise), or a *completed* set missing its primary metric, then `400 INVALID_SET_FOR_EXERCISE` and nothing is written. Given an `exerciseId` not in the user's catalog → `400 EXERCISE_NOT_FOUND`.
7. **User deletion still works.** Deleting a `User` who has workouts referencing their own exercises succeeds (cascade), proven by an integration test.
8. **System stays green.** `exercise_set` is removed from the sync protocol (API schema + service + `@nexus/types`) and from the mobile sync executor; web and mobile typecheck; the web Workouts detail view renders the new tree read-only (editing returns in Story 12.7). Full API test suite, web tests, and all typechecks pass.

## Tasks / Subtasks

- [x] **T0 — Safety first** (AC 1)
  - [x] Run `./infrastructure/scripts/backup.sh` and confirm a fresh archive in `backups/daily/`.
- [x] **T1 — Prisma schema + migration** (AC 1, 7)
  - [x] Edit `apps/api/prisma/schema.prisma` per "Prisma models" below; add `exercises Exercise[]` to `User`; remove `ExerciseSet`.
  - [x] `cd apps/api && npx prisma migrate dev --name training_domain` — see "Migration guardrail" before running.
  - [x] Verify `npx prisma migrate status` is clean and the generated SQL only touches the four tables.
- [x] **T2 — Shared types** (AC 4, 5, 8) — `packages/types/src/`
  - [x] `enums.ts`: `ExerciseTrackingType` enum (`WEIGHT_REPS`, `BODYWEIGHT_REPS`, `DURATION`, `DISTANCE`), same style as existing enums.
  - [x] `entities.ts`: replace `ExerciseSet` with `Exercise`, `WorkoutExercise` (embeds `exercise: Exercise`), `WorkoutSet`; extend `WorkoutLog` (`startedAt`, `endedAt`, `note`, `perceivedEffort`, `exercises: WorkoutExercise[]`, no more `exerciseSets`).
  - [x] `api.ts`: replace `ExerciseSetInput` with `WorkoutSetInput` / `WorkoutExerciseInput`; update `CreateWorkoutRequest` (`startedAt?`) and `UpdateWorkoutRequest`; add `CreateExerciseRequest`, `UpdateExerciseRequest`.
  - [x] `sync.ts`: remove `'exercise_set'` from `entityType` (Story 12.3 adds the new training entity types).
  - [x] Rebuild: `pnpm --filter @nexus/types build` (the API's Docker image consumes `dist/`).
- [x] **T3 — Exercise catalog + service + routes** (AC 2, 3)
  - [x] `apps/api/src/lib/exercise-catalog.ts`: the seed list (below), exported as a readonly array of `{ name, trackingType, restSeconds }`.
  - [x] `apps/api/src/schemas/exercise-schema.ts`: Zod schemas for create/update/list query.
  - [x] `apps/api/src/services/exercise-service.ts`: `list` (with lazy seed), `create`, `update`, `findOwnedOrThrow`.
  - [x] `apps/api/src/routes/exercises/` (`index.ts`, `list.ts`, `create.ts`, `update.ts`) — same thin-route pattern as `routes/workouts/`; register in `app.ts` at `/api/v1/exercises`.
- [x] **T4 — Workout service/schema rewrite** (AC 4, 5, 6)
  - [x] `workout-schema.ts`: new create/update schemas (below). Keep `calendarDateSchema`, `expectedUpdatedAtSchema`.
  - [x] `workout-service.ts`: include `{ exercises: { orderBy: position, include: { exercise: true, sets: { orderBy: position } } } }` everywhere; `toApiWorkout` maps the tree; `update` keeps the existing CAS logic verbatim (including the forced `updatedAt` in `data` — read its comments) and replaces the tree inside the same `$transaction`: `workoutExercise.deleteMany` (sets cascade) then create each exercise with nested `sets: { create: [...] }`.
  - [x] Validate exercise ownership + per-type set rules **inside** the transaction before writing (one `exercise.findMany({ where: { id: { in }, userId } })`).
  - [x] Extract the per-type rule as a pure exported function `validateSetForTrackingType(set, trackingType)` in `apps/api/src/lib/workout-set-rules.ts` (reused by the Story 12.3 sync path).
- [x] **T5 — Remove `exercise_set` sync** (AC 8)
  - [x] `apps/api/src/schemas/sync-schema.ts`: drop `'exercise_set'` from the enum.
  - [x] `apps/api/src/services/sync-service.ts`: delete `applyExerciseSet`, its schema, its `case`, and the `exerciseSetSchema` import.
  - [x] `apps/api/tests/integration/routes/sync.test.ts`: delete the two `exercise_set` tests (lines ~351–400) and any `exerciseSet` cleanup.
  - [x] Mobile: remove `'exercise_sets'` from `OfflineTableName`, `OFFLINE_TABLES` (`src/offline/database.ts`) and from the table→entityType map and payload switch in `src/offline/sync-executor.ts`. **Leave** `ExerciseSetModel`, its `modelClasses` entry and the WatermelonDB `exercise_sets` table in place — Story 12.3 removes them with a proper v4→v5 migration (no mobile UI ever created rows in it).
- [x] **T6 — Web interim** (AC 8)
  - [x] `apps/web/src/views/WorkoutDetailView.vue`: render `workout.exercises` read-only (exercise name, then one line per set formatted by tracking type — see "Set display"); remove `onAddSet` and the `ExerciseSetForm` usage; add a one-line note "L'édition des exercices arrive bientôt." Keep delete + its modal untouched.
  - [x] Delete `apps/web/src/components/workouts/ExerciseSetForm.vue`.
  - [x] `WorkoutsView.vue`, `useWorkouts.ts`, `workouts.api.ts`, `WorkoutForm.vue`: only type-level adjustments if needed (they don't read `exerciseSets` today).
- [x] **T7 — Tests** (all ACs)
  - [x] Rewrite `apps/api/tests/integration/routes/workouts.test.ts` for the new tree (create, list order, get, full-tree PUT incl. positions, CAS 409, per-type 400, foreign exercise 400, other-user 404, delete cascade). Cleanup order in `afterAll`: `workoutLog.deleteMany` → `exercise.deleteMany` → user.
  - [x] New `apps/api/tests/integration/routes/exercises.test.ts`: seed on first GET, idempotent second GET, concurrent `Promise.all` GETs → no duplicates, no re-seed after rename/archive, `includeArchived`, name conflict 409 (case-insensitive), `trackingType` change blocked when in use, other-user 404, **user deletion with workouts succeeds (AC 7)**.
  - [x] Replace the fake-Prisma `apps/api/src/services/workout-service.test.ts` with `apps/api/src/lib/workout-set-rules.test.ts`: table-driven unit tests of `validateSetForTrackingType` (all four types × allowed/forbidden fields × completed/planned). The tree logic is covered by integration tests against real Postgres — a hand-rolled fake of nested creates would mostly test the fake.
  - [x] Run: `pnpm --filter @nexus/api test`, `pnpm --filter @nexus/web test`, `pnpm -r typecheck`, `pnpm lint`.

### Review Findings

Code review 2026-09-23 (Blind Hunter + Edge Case Hunter + Acceptance Auditor, read-only subagents). 0 decision-needed, 12 patch, 4 defer, 9 dismissed.

- [x] [Review][Patch] Exercises-only PUT without expectedUpdatedAt issues no UPDATE (empty `data`): updatedAt not bumped, no row lock → concurrent PUTs merge trees, later CAS blind [apps/api/src/services/workout-service.ts update()]
- [x] [Review][Patch] endedAt/startedAt order only checked when both are in the same body — must compare against stored values [apps/api/src/services/workout-service.ts, schemas/workout-schema.ts]
- [x] [Review][Patch] Case-insensitive exercise-name uniqueness bypassable (lazy seed, concurrent create/rename, NFC vs NFD) — enforce in DB via normalized `nameKey` [apps/api/prisma/schema.prisma, services/exercise-service.ts]
- [x] [Review][Patch] trackingType change races a workout PUT (count-then-update, no lock) — lock Exercise rows [apps/api/src/services/exercise-service.ts update(), workout-service.ts assertTreeValid()]
- [x] [Review][Patch] Stale client sending legacy `exerciseSets` gets a silent 200 no-op — reject unknown keys (`.strict()`) [apps/api/src/schemas/workout-schema.ts]
- [x] [Review][Patch] ISO timestamps with a UTC offset (+02:00) rejected — accept offsets [apps/api/src/schemas/workout-schema.ts]
- [x] [Review][Patch] Large tree replacement may exceed Prisma's 5 s interactive-transaction default — explicit timeout [apps/api/src/services/workout-service.ts]
- [x] [Review][Patch] Rewrite dropped concurrency/auth tests (TOCTOU PUT vs DELETE, concurrent CAS race, TOKEN_EXPIRED on every route) — restore on the new tree [apps/api/tests/integration/routes/workouts.test.ts]
- [x] [Review][Patch] Weak tests: unchecked setup PUT, seed asserted as ">= 50" with no restSeconds check, incomplete tracking-type matrix, fragile AC7 cleanup [exercises.test.ts, workout-set-rules.test.ts]
- [x] [Review][Patch] formatWorkoutSet: sub-km distances render "0,0 km" with absurd pace; no default branch for unknown trackingType [apps/web/src/lib/format.ts]
- [x] [Review][Patch] architecture.md still says `onDelete: Restrict` and seed "upsert" — align with code (NoAction, createMany skipDuplicates) [_bmad-output/planning-artifacts/architecture.md]
- [x] [Review][Patch] AC 8 "full suite green" literally unmet by pre-existing time-bomb tests + lint errors — fix them in a separate chore commit (BullMQ flake stays environmental) [habits.test.ts, CalendarView.test.ts, lint files] — fixed in the follow-up `chore(test)` commit right after this story's commit
- [x] [Review][Defer] Completed set with reps = 0 or WEIGHT_REPS without weightKg accepted — progression (Story 12.2) must ignore/handle them rather than compute a bogus e1RM — deferred to 12.2
- [x] [Review][Defer] No DB uniqueness on WorkoutExercise/WorkoutSet `position` — positions are server-generated today; revisit with fine-grained sync writes in Story 12.3 — deferred to 12.3
- [x] [Review][Defer] GET /workouts unpaginated, returns full trees — pre-existing (list was unpaginated before), single user — deferred
- [x] [Review][Defer] Seed is one-shot, not versioned — catalog additions never reach already-seeded users — deferred

## Dev Notes

### Context
Epic 12 replaces the summary-per-exercise model of Stories 6.2/6.5 (`ExerciseSet`: one row = "4 × 8 @ 80 kg") with a set-by-set model. Source of truth: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-09-23.md` and `architecture.md` → "Training domain (Epic 12)". **Production holds 0 `WorkoutLog` / 0 `ExerciseSet` rows** (verified 2026-09-23) — clean replacement, no data-conversion SQL.

This story is **API + minimal client compatibility only**. Out of scope: progression endpoint + dashboard (12.2), sync entity types + WatermelonDB (12.3), all new mobile UI (12.4–12.6), web editing UI (12.7).

### Prisma models

```prisma
enum ExerciseTrackingType {
  WEIGHT_REPS
  BODYWEIGHT_REPS
  DURATION
  DISTANCE
}

model Exercise {
  id           String               @id @default(uuid())
  userId       String
  user         User                 @relation(fields: [userId], references: [id], onDelete: Cascade)
  name         String
  trackingType ExerciseTrackingType
  restSeconds  Int?
  isSeeded     Boolean              @default(false)
  archivedAt   DateTime?
  createdAt    DateTime             @default(now())
  updatedAt    DateTime             @updatedAt
  workoutExercises WorkoutExercise[]

  @@unique([userId, name])
  @@index([userId])
}

model WorkoutLog {
  // existing: id, userId, user, date @db.Date, name, createdAt, updatedAt
  startedAt       DateTime?
  endedAt         DateTime?
  note            String?
  perceivedEffort Int?
  exercises       WorkoutExercise[]
  @@index([userId])
}

model WorkoutExercise {
  id           String       @id @default(uuid())
  workoutLogId String
  workoutLog   WorkoutLog   @relation(fields: [workoutLogId], references: [id], onDelete: Cascade)
  exerciseId   String
  exercise     Exercise     @relation(fields: [exerciseId], references: [id], onDelete: NoAction)
  position     Int
  note         String?
  createdAt    DateTime     @default(now())
  updatedAt    DateTime     @updatedAt
  sets         WorkoutSet[]

  @@index([workoutLogId])
  @@index([exerciseId])
}

model WorkoutSet {
  id                String          @id @default(uuid())
  workoutExerciseId String
  workoutExercise   WorkoutExercise @relation(fields: [workoutExerciseId], references: [id], onDelete: Cascade)
  position          Int
  reps              Int?
  weightKg          Float?
  durationSec       Int?
  distanceM         Float?
  elevationM        Float?
  rpe               Int?
  completedAt       DateTime?
  createdAt         DateTime        @default(now())
  updatedAt         DateTime        @updatedAt

  @@index([workoutExerciseId])
}
```

- **Why `onDelete: NoAction`, not `Restrict`, on `WorkoutExercise.exercise`:** deleting a `User` cascades to both `WorkoutLog` (→ `WorkoutExercise`) and `Exercise`. Postgres checks `RESTRICT` immediately per row, so if the `Exercise` rows are reached first the user deletion fails. `NO ACTION` is checked at end of statement, after the cascade has also removed the `WorkoutExercise` rows. It still prevents deleting an exercise that is in use on its own (no DELETE route exists anyway). AC 7 tests this.
- Case-insensitive name uniqueness: the DB constraint is case-sensitive; enforce case-insensitivity in the service (`findFirst({ where: { userId, name: { equals: name, mode: 'insensitive' } } })` before create/rename) and still map Prisma `P2002` → `409 EXERCISE_NAME_TAKEN` for the race.
- Trim names (`z.string().trim().min(1).max(100)`), same as the existing workout name schema.

### Migration guardrail — read before T1
`apps/api` has no separate dev database: `prisma migrate dev` runs against **Mel's real data** (`NEXUS_DATABASE_URL`, the docker-compose Postgres). If `migrate dev` reports drift and offers to **reset the database, answer NO / abort** — a reset wipes everything. In that case stop, report the drift, and use `prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --script` to write the migration SQL by hand into a new migration folder, then `prisma migrate deploy`. The backup from T0 is the rollback path (`gunzip`/`pg_restore` — see `infrastructure/scripts/restore-test.sh` for the restore commands).

After migrating, the running API container still has the old Prisma client: rebuild it (`docker compose --env-file .env -f infrastructure/docker-compose.yml up -d --build api`) — mention this to Mel rather than doing it if another session might be using the stack.

### Seed catalog (`exercise-catalog.ts`)
`restSeconds`: 120 for heavy compound WEIGHT_REPS, 90 other WEIGHT_REPS/BODYWEIGHT_REPS, 60 DURATION, `null` DISTANCE.

- WEIGHT_REPS: Développé couché, Développé incliné haltères, Développé militaire, Squat, Soulevé de terre, Soulevé de terre roumain, Rowing barre, Rowing haltère, Tirage vertical, Tirage horizontal, Presse à cuisses, Fentes haltères, Hip thrust, Curl biceps, Curl marteau, Extension triceps poulie, Élévations latérales, Écarté poulie, Face pull, Leg curl, Leg extension, Mollets debout
- BODYWEIGHT_REPS: Tractions, Tractions supination, Pompes, Pompes diamant, Pompes déclinées, Dips, Muscle-up, Squat au poids du corps, Pistol squat, Fentes sautées, Relevés de jambes suspendu, Toes to bar, Burpees, Australian pull-ups, Pike push-ups, Handstand push-ups
- DURATION: Gainage, Gainage latéral, L-sit, Hollow body hold, Planche (tuck), Front lever (tuck), Poirier, Dead hang, Chaise, Corde à sauter
- DISTANCE: Course à pied, Vélo, Rameur, Marche, Natation (53 entries total)

Seeding algorithm in `exercise-service.ts::list`: if `count({ where: { userId, isSeeded: true } }) === 0` (archived included), `createMany({ data: catalog.map(... isSeeded: true), skipDuplicates: true })` — `skipDuplicates` makes concurrent first calls safe (unique `[userId, name]`) and avoids clobbering a custom exercise Mel already created with a catalog name. Then query and return. A renamed/archived seeded row still counts as `isSeeded`, so no re-seed. Known, accepted edge: if Mel created a custom "squat" before his first catalog read, the seed still adds "Squat" (the DB unique is case-sensitive and the seed does not run the case-insensitive pre-check) — he can archive one; not worth extra logic for a one-time event.

### Workout API shapes

```ts
createWorkoutSchema = z.object({ date: calendarDateSchema, name: z.string().trim().min(1).max(100), startedAt: z.string().datetime().optional() })

workoutSetInputSchema = z.object({
  reps: z.number().int().min(0).max(10_000).nullable().optional(),
  weightKg: z.number().finite().min(-500).max(2_000).nullable().optional(),   // negative only allowed for BODYWEIGHT_REPS (rule fn)
  durationSec: z.number().int().positive().max(86_400).nullable().optional(),
  distanceM: z.number().finite().positive().max(1_000_000).nullable().optional(),
  elevationM: z.number().finite().min(0).max(20_000).nullable().optional(),
  rpe: z.number().int().min(1).max(10).nullable().optional(),
  completedAt: z.string().datetime().nullable().optional(),
})
workoutExerciseInputSchema = z.object({ exerciseId: z.string().uuid(), note: z.string().trim().max(500).nullable().optional(), sets: z.array(workoutSetInputSchema).max(50) })
updateWorkoutSchema = z.object({
  name, date (optional), startedAt/endedAt: z.string().datetime().nullable().optional(),
  note: z.string().trim().max(2_000).nullable().optional(),
  perceivedEffort: z.number().int().min(1).max(10).nullable().optional(),
  exercises: z.array(workoutExerciseInputSchema).max(50).optional(),
  expectedUpdatedAt: expectedUpdatedAtSchema,
})
```
Also refine: `endedAt` ≥ `startedAt` when both present (400).

### Per-tracking-type set rules (`validateSetForTrackingType`)
| trackingType | allowed | required when `completedAt` set | extra |
|---|---|---|---|
| WEIGHT_REPS | reps, weightKg, rpe | reps | weightKg ≥ 0 |
| BODYWEIGHT_REPS | reps, weightKg, rpe | reps | weightKg may be negative (assistance) |
| DURATION | durationSec, weightKg, rpe | durationSec | weightKg ≥ 0 or negative (assistance) |
| DISTANCE | distanceM, durationSec, elevationM, rpe | distanceM and durationSec | — |

"Allowed" means any other metric field must be `null`/absent. Planned (uncompleted) sets may leave required fields empty — they come from "Refaire" pre-fill (Story 12.4). Return a reason string so the 400 message says which field is wrong.

### Response mapping
`toApiWorkout` returns `{ id, userId, date (YYYY-MM-DD), name, startedAt, endedAt, note, perceivedEffort, exercises: [{ id, position, note, exercise: toApiExercise(...), sets: [{ id, position, reps, weightKg, durationSec, distanceM, elevationM, rpe, completedAt }] }], createdAt, updatedAt }` — all dates ISO strings, `null`s preserved. `toApiExercise`: `{ id, name, trackingType, restSeconds, isSeeded, archived: archivedAt !== null, createdAt, updatedAt }`.

### Set display (web interim, reused later)
WEIGHT_REPS `8 × 80 kg` · BODYWEIGHT_REPS `10 reps` / `8 reps +10 kg` / `6 reps −20 kg (assisté)` · DURATION `45 s` (≥60 s → `1 min 30`) · DISTANCE `5,0 km en 27:00 · 5:24 /km` (+ `· 120 m D+`). Uncompleted sets muted with "(prévu)". Put the formatter in `apps/web/src/lib/format.ts`.

### Files being modified — current state & what to preserve
- `workout-service.ts`: `findOwnedOrThrow` ownership pattern, `isRecordNotFound` P2025 mapping, `update`'s CAS block with the forced `updatedAt` (**keep verbatim** — its comments explain a real Prisma no-op pitfall), `deleteWorkout`. Changes: include shape, mapping, tree replacement, validation.
- `routes/workouts/*.ts`: unchanged apart from types; envelope `{ data, error: null }` (ARCH-6).
- `sync-service.ts`: only the `exercise_set` removal; don't touch the advisory-lock / idempotency machinery.
- `WorkoutDetailView.vue`: preserve loading skeleton, not-found state, delete modal and its error handling.
- Mobile: see T5 — only sync wiring removed; do not add a WatermelonDB migration in this story.

### Conventions
Error codes SCREAMING_SNAKE_CASE via `NexusError(code, status, message)`; kebab-case files; `.js` import suffixes in the API (ESM); comments explain *why*, matching the density of `workout-service.ts`. Commit style: `feat(api): ...` with the Co-Authored-By trailer.

### References
- [Source: _bmad-output/planning-artifacts/sprint-change-proposal-2026-09-23.md#4.2]
- [Source: _bmad-output/planning-artifacts/architecture.md#Training domain (Epic 12)]
- [Source: _bmad-output/planning-artifacts/epics.md#Story 12.1]
- [Source: _bmad-output/planning-artifacts/prds/prd-NEXUS-2026-06-18/prd.md#FR-13]
- [Source: _bmad-output/implementation-artifacts/deferred-work.md — workout CAS / DELETE history (lines 24–27)]
- [Source: apps/api/src/services/workout-service.ts, apps/api/src/services/sync-service.ts:263-296]

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (claude-opus-5-5)

### Debug Log References

- Pre-migration backup: `backups/daily/nexus-2026-09-23.tar.gz` + a frozen copy kept outside the rotation (session scratchpad `pre-12-1.tar.gz`).
- `ExerciseSet` / `WorkoutLog` row counts re-checked at 0 right before applying the DROP.
- Red phase observed: `exercises.test.ts` 8/8 failing with 404 before the routes existed.
- Full API run #1: 11 files failed in `beforeAll` (parallel startup contention against the live stack); run #2: 3 failures, all pre-existing (see Completion Notes). Isolated re-runs (×2) reproduced exactly those 3.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- **Migration method deviates from T1's literal command, deliberately:** instead of `prisma migrate dev` (which can detect drift on the `Unsupported("tsvector")` generated columns and offer a database reset against Mel's real data), the SQL was produced with `prisma migrate diff --from-schema-datamodel <pre-change schema copy> --to-schema-datamodel prisma/schema.prisma --script` (pure file diff, never touches the DB), reviewed (only the enum, `WorkoutLog` ALTER, `ExerciseSet` DROP and the 3 new tables), saved as `prisma/migrations/20260923120000_training_domain/migration.sql`, and applied with `prisma migrate deploy` (never resets). `migrate status` clean afterwards.
- Catalog: 53 French exercises (22 WEIGHT_REPS, 16 BODYWEIGHT_REPS, 10 DURATION, 5 DISTANCE), seeded lazily/idempotently; list sorted in JS with the `fr` collator because Postgres' default collation puts "Écarté"/"Élévations" after "Z".
- `WorkoutExercise.exercise` uses `onDelete: NoAction` — AC 7 test proves a user with workouts referencing their exercises can be deleted.
- `validateSetForTrackingType` (pure, `lib/workout-set-rules.ts`) is shared-ready for Story 12.3's sync path; tree validation runs inside the update transaction before the CAS write, so a 400 never masquerades as a 409 and nothing is written on rejection.
- CAS block in `workout-service.ts::update` kept verbatim in logic; only its comments' vocabulary updated (`exerciseSets` → exercise tree).
- Sync: `exercise_set` removed from API schema/service, `@nexus/types`, and mobile `OFFLINE_TABLES`/executor; `ExerciseSetModel` + WatermelonDB table intentionally left for Story 12.3's v4→v5 migration.
- Web interim: `WorkoutDetailView.vue` renders the tree read-only via a new `formatWorkoutSet` (French number formatting, pace, assisted/added load, "(prévu)" for uncompleted sets); `ExerciseSetForm.vue` deleted. Found and fixed during TDD a "4:60 /km" rounding bug in the pace formatter (regression test added).
- Tests: `exercises.test.ts` (8, new), `workouts.test.ts` (14, rewritten), `workout-set-rules.test.ts` (29, new, replaces the fake-Prisma `workout-service.test.ts`), `format.test.ts` web (6, new); `sync.test.ts` lost its 2 `exercise_set` tests.
- Regression: all typechecks pass (types/api/web/mobile); API 269/272 and web 71/74 — the 6 failures are pre-existing and outside this story (2 hard-coded-date "time bombs" in `habits.test.ts` AC4 and `CalendarView.test.ts`, plus the known BullMQ flake in `notes`/`chat` caused by the live API container's workers). `pnpm lint` has 6 pre-existing errors, none in files touched here (ESLint clean on all changed .ts files). All logged in `deferred-work.md`.
- **Operational follow-up for Mel:** the running `api` Docker container still has the pre-migration Prisma client and will error on workout routes until rebuilt: `docker compose --env-file .env -f infrastructure/docker-compose.yml up -d --build api`.

### File List

- apps/api/prisma/schema.prisma (modified)
- apps/api/prisma/migrations/20260923120000_training_domain/migration.sql (new)
- apps/api/prisma/migrations/20260923130000_exercise_name_key/migration.sql (new, review patch)
- apps/api/src/app.ts (modified)
- apps/api/src/lib/exercise-catalog.ts (new)
- apps/api/src/lib/workout-set-rules.ts (new)
- apps/api/src/lib/workout-set-rules.test.ts (new)
- apps/api/src/routes/exercises/index.ts (new)
- apps/api/src/routes/exercises/list.ts (new)
- apps/api/src/routes/exercises/create.ts (new)
- apps/api/src/routes/exercises/update.ts (new)
- apps/api/src/schemas/exercise-schema.ts (new)
- apps/api/src/schemas/sync-schema.ts (modified)
- apps/api/src/schemas/workout-schema.ts (modified)
- apps/api/src/services/exercise-service.ts (new)
- apps/api/src/services/sync-service.ts (modified)
- apps/api/src/services/workout-service.ts (modified)
- apps/api/src/services/workout-service.test.ts (deleted)
- apps/api/tests/integration/routes/exercises.test.ts (new)
- apps/api/tests/integration/routes/sync.test.ts (modified)
- apps/api/tests/integration/routes/workouts.test.ts (modified)
- apps/mobile/src/offline/database.ts (modified)
- apps/mobile/src/offline/sync-executor.ts (modified)
- apps/web/src/api/workouts.api.ts (modified)
- apps/web/src/components/workouts/ExerciseSetForm.vue (deleted)
- apps/web/src/lib/format.ts (modified)
- apps/web/src/lib/format.test.ts (new)
- apps/web/src/views/WorkoutDetailView.vue (modified)
- packages/types/src/api.ts (modified)
- packages/types/src/entities.ts (modified)
- packages/types/src/enums.ts (modified)
- packages/types/src/sync.ts (modified)
- _bmad-output/planning-artifacts/architecture.md (modified, review patch)
- _bmad-output/implementation-artifacts/deferred-work.md (modified)
- _bmad-output/implementation-artifacts/sprint-status.yaml (modified)

## Change Log

- 2026-09-23 — Story 12.1 implemented: set-by-set training schema (Exercise/WorkoutExercise/WorkoutSet, ExerciseSet dropped), seeded per-user exercise catalog + /exercises routes, full-tree workout API with per-tracking-type validation and CAS, `exercise_set` removed from sync, web detail view made read-only on the new model. Status → review.
- 2026-09-23 — Code review (3 read-only layers): 11 patches applied — DB-enforced case/Unicode-insensitive exercise names (`nameKey`, 2nd migration), row locks between trackingType changes and workout writes, forced `updatedAt` on every workout update (no merged trees under concurrent PUTs), endedAt checked against stored startedAt, `.strict()` update schema (legacy `exerciseSets` → 400), offset timestamps accepted, 15 s transaction timeout, restored concurrency/auth tests, stronger seed/rules/cleanup tests, sub-km distances in the web formatter, architecture.md aligned. 4 findings deferred, 9 dismissed. API suite 303/306 (3 pre-existing, see deferred-work), all typechecks green. Status → done.
