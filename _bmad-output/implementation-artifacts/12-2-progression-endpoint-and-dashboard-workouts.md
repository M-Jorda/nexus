---
baseline_commit: fc4bc5cb16756b983645b8240a28ab1e0d68a4a5
---

# Story 12.2: Progression endpoint and dashboard workouts

Status: done

## Story

As Mel,
I want to see how each exercise progresses and see today's session on my dashboard,
so that my training history turns into visible progress.

## Acceptance Criteria

1. **Progression series.** Given `GET /api/v1/exercises/:id/progress`, when called, then it returns `{ exercise, metric, points }` with **one point per workout** containing that exercise, ordered by workout date ascending (then `createdAt`), computed from **completed sets only** (`completedAt` not null):
   - WEIGHT_REPS → `metric: 'E1RM_KG'`, value = best estimated 1RM of the session (Epley `weightKg × (1 + reps / 30)`, and exactly `weightKg` when `reps === 1`);
   - BODYWEIGHT_REPS → `metric: 'MAX_REPS'`, value = most reps in a set (ties broken by the higher `weightKg`, null treated as 0);
   - DURATION → `metric: 'MAX_DURATION_SEC'`, value = longest `durationSec`;
   - DISTANCE → `metric: 'BEST_PACE_SEC_PER_KM'`, value = fastest `durationSec / (distanceM / 1000)` (lower is better).
   Each point also carries `workoutId`, `date` and the `bestSet` that produced it.
2. **Meaningless sets are ignored, not counted** (deferred from the 12.1 review): WEIGHT_REPS sets with `reps < 1` or null/≤0 `weightKg`; BODYWEIGHT_REPS sets with `reps < 1`; DURATION sets without `durationSec`; DISTANCE sets without both `distanceM` and `durationSec`. A workout whose sets for that exercise are all ignored or planned produces **no point**.
3. **Ownership.** Another user's exercise → `404 EXERCISE_NOT_FOUND`; an archived exercise of the user still returns its history.
4. **Dashboard.** Given a Workout Log dated `today` (the summary's `date` param, same semantics as the other sections) with at least one completed set, when `GET /api/v1/dashboard/summary` is called, then `workouts.today` lists it as `{ id, name, exerciseCount, completedSetCount }`; a log with no completed set is not listed; a failing workout sub-query falls back to `{ today: [] }` without breaking the rest of the summary (existing `settle` pattern).
5. **Web dashboard shows it.** The web Dashboard renders a "Séance du jour" widget: one line per listed workout ("Push · 5 exercices · 14 séries") linking to `/workouts/:id`, or "Pas de séance aujourd'hui." when empty; skeleton while loading, same card pattern as the other widgets.
6. **System stays green.** All typechecks, API/web tests and lint pass (known BullMQ `notes`/`chat` flake excepted, see deferred-work.md).

## Tasks / Subtasks

- [x] **T1 — Shared types** (AC 1, 4) — `packages/types/src/api.ts`
  - [x] `ProgressMetric` union `'E1RM_KG' | 'MAX_REPS' | 'MAX_DURATION_SEC' | 'BEST_PACE_SEC_PER_KM'`; `ProgressPoint { workoutId; date; value; bestSet: WorkoutSet }`; `ExerciseProgress { exercise: Exercise; metric; points: ProgressPoint[] }`.
  - [x] `DashboardWorkout { id; name; exerciseCount; completedSetCount }`; add `workouts: { today: DashboardWorkout[] }` to `DashboardSummary`.
  - [x] `pnpm --filter @nexus/types build`.
- [x] **T2 — Pure progression logic** (AC 1, 2) — `apps/api/src/lib/progression.ts` + `progression.test.ts`
  - [x] `metricFor(trackingType)`, `setScore(set, trackingType): number | null` (null = ignored per AC 2), `isBetter(metric, a, b)` (pace: lower wins), `buildProgress(trackingType, sessions)` → points.
  - [x] Table-driven unit tests: Epley incl. reps = 1, reps = 0 / null weight ignored, bodyweight tie-break on load, assisted (negative) load ranks below unassisted at equal reps, pace lower-is-better, planned sets ignored, exercise used twice in one workout → one point with the overall best.
- [x] **T3 — Service + route** (AC 1–3)
  - [x] `exercise-service.ts::getProgress(fastify, userId, exerciseId)`: `findFirst({ id, userId })` → 404 otherwise (archived allowed); load `workoutExercise.findMany({ where: { exerciseId, workoutLog: { userId } }, include: { workoutLog: { select: { id, date, createdAt } }, sets: { where: { completedAt: { not: null } } } } })`; group by workoutLog; delegate to `buildProgress`.
  - [x] `routes/exercises/progress.ts` — `GET /:id/progress`, registered in `routes/exercises/index.ts`.
  - [x] Integration tests in `tests/integration/routes/exercises.test.ts`: series for WEIGHT_REPS (values + order across 3 workouts on different dates), ignored-only workout yields no point, DISTANCE pace, other user 404, archived OK.
- [x] **T4 — Dashboard** (AC 4)
  - [x] `workout-service.ts::listForDashboard(fastify, userId, date)`: workouts on `date` with `exercises: { include: { _count: { select: { sets: { where: { completedAt: { not: null } } } } } } }` (or equivalent) → keep those with ≥ 1 completed set.
  - [x] `dashboard-service.ts`: add a `settle(fastify, 'workouts', …, [])` entry to the `Promise.all` and `workouts: { today }` to the result.
  - [x] Unit test in `dashboard-service.test.ts` (mock `workout-service.js` like the other services) incl. fallback on rejection; integration assertion in `dashboard.test.ts` that a completed session on the requested `date` is listed and a planned-only one is not.
- [x] **T5 — Web widget** (AC 5)
  - [x] `apps/web/src/components/dashboard/WorkoutsWidget.vue` (props `workouts`, `isLoading`; emits `open(id?)`), mirroring `HabitWidget.vue`'s card/skeleton/empty structure and French copy.
  - [x] Mount it in `DashboardView.vue` left column under `NutritionWidget`; navigation via the view's existing `goTo`.
  - [x] Update `DashboardView.test.ts` fixture (add `workouts: { today: [] }`) and add a test rendering one workout line + its link; same fixture fix in `tests/integration/dashboard-quick-capture.spec.ts`.
- [x] **T6 — Validate** (AC 6): `pnpm -r typecheck`, `pnpm --filter @nexus/api test`, `pnpm --filter @nexus/web test`, `pnpm lint`.

### Review Findings

Code review 2026-09-23 (Blind Hunter + Edge Case Hunter + Acceptance Auditor, read-only subagents). 0 decision-needed, 10 patch, 3 defer, 13 dismissed.

- [x] [Review][Patch] Epley unbounded with reps: a 100-rep light set beats a real heavy set — cap reps at 12 in the formula [apps/api/src/lib/progression.ts]
- [x] [Review][Patch] DISTANCE/DURATION accept durationSec ≤ 0 — a 0 s pace always "wins"; ignore non-positive durations (defensive for 12.3 sync) [apps/api/src/lib/progression.ts]
- [x] [Review][Patch] Undocumented DURATION load tie-break; no DISTANCE tie-break — document/test the former, prefer the longer distance at equal pace [apps/api/src/lib/progression.ts]
- [x] [Review][Patch] Nondeterministic bestSet / point order on ties — orderBy in getProgress + final workoutId sort key [apps/api/src/services/exercise-service.ts, lib/progression.ts]
- [x] [Review][Patch] Dashboard exerciseCount includes never-started exercises ("5 exercices · 1 série") — count only exercises with a completed set [apps/api/src/services/workout-service.ts listForDashboard]
- [x] [Review][Patch] Web workout create/update/delete don't invalidate ['dashboard','summary'] — stale "Séance du jour" for up to 30 s, deleted session still linked [apps/web/src/composables/useWorkouts.ts]
- [x] [Review][Patch] Tests: dashboard setup PUTs unchecked + fixed date shared with other tests; T3 WEIGHT_REPS test has only 2 valued points; no BODYWEIGHT_REPS integration case; default-date path untested; wrong "triple-ish" comment [dashboard.test.ts, exercises.test.ts, dashboard-service.test.ts, progression.test.ts]
- [x] [Review][Patch] architecture.md pace formula says `durationSec / distanceM` (s/m) — spec/code use s/km [_bmad-output/planning-artifacts/architecture.md]
- [x] [Review][Patch] French plural wrong for 0 ("0 séries") [apps/web/src/components/dashboard/WorkoutsWidget.vue]
- [x] [Review][Patch] Unit tests miss 0/negative duration and equal-pace cases [apps/api/src/lib/progression.test.ts]
- [x] [Review][Defer] BEST_PACE mixes distances — a 200 m stride beats a 10 km run; per-distance or minimum-distance pace is a product choice for the progression UI (12.6/12.7) — deferred
- [x] [Review][Defer] GET /exercises/:id/progress loads the full history, no window/pagination — single user, small volume — deferred
- [x] [Review][Defer] Web dashboard query key ignores the local date (stale "today" across midnight) — pre-existing in useDashboard.ts — deferred

## Dev Notes

### Context
Second story of Epic 12 (`sprint-change-proposal-2026-09-23.md`, FR-31 progression + FR-13's "appears in the Dashboard summary" consequence that Epic 6/8 never delivered). Builds strictly on Story 12.1's model (`Exercise.trackingType`, `WorkoutSet.completedAt`). **Out of scope:** mobile progression screen and mobile dashboard widget (Story 12.6 — note added there), web progression chart (12.7).

### Response shapes
```ts
GET /api/v1/exercises/:id/progress →
{ data: { exercise: Exercise, metric: ProgressMetric, points: Array<{ workoutId, date /* YYYY-MM-DD */, value: number, bestSet: WorkoutSet }> }, error: null }

DashboardSummary.workouts = { today: Array<{ id, name, exerciseCount, completedSetCount }> }
```
Round `value` only at display time — return full precision (E1RM e.g. 93.33…).

### Scoring rules (lib/progression.ts)
| trackingType | score(set) | ignored when | better |
|---|---|---|---|
| WEIGHT_REPS | `reps === 1 ? w : w * (1 + reps/30)` | reps < 1, w null or ≤ 0 | higher |
| BODYWEIGHT_REPS | primary `reps`, tie → `weightKg ?? 0` | reps < 1 | higher (lexicographic) |
| DURATION | `durationSec` | durationSec null | higher |
| DISTANCE | `durationSec / (distanceM/1000)` | either null / distanceM ≤ 0 | **lower** |
BODYWEIGHT_REPS needs a tie-break, so keep `bestSet` selection separate from the plain numeric `value` (value = reps).

### Files being modified — current state & what to preserve
- `dashboard-service.ts`: parallel `Promise.all` of `settle(...)` sub-queries with per-section fallbacks, `date` param = client-local day (UTC fallback). Add one entry; don't change existing sections or the `settle` semantics.
- `routes/exercises/index.ts`: add the progress route; keep "no DELETE route" comment.
- `exercise-service.ts` (post-12.1 review): `toApiExercise`, `nameKey` normalization, locked `update` transaction — untouched besides the new `getProgress`.
- `workout-service.ts`: add `listForDashboard`; untouched otherwise (CAS/locking logic from the 12.1 review must stay).
- `DashboardView.vue`: 2-column grid (`nav:grid-cols-2`), left column Habit + Nutrition, right Calendar + Streaks, notes then graph below; stale-while-revalidate error handling at the top — preserve.

### Previous story intelligence (12.1)
- Integration tests run against the live dev Postgres; create users via Prisma and **sign tokens with `app.jwt.sign({ sub, type: 'access' })`** — `/auth/login` is rate-limited to 10 req/min and trips with many users.
- `afterAll` cleanup order: `workoutLog.deleteMany` → `exercise.deleteMany` → users (WorkoutExercise → Exercise is NO ACTION).
- Catalog is lazily seeded on `GET /exercises` — tests needing catalog ids must call it first.
- Known environmental failures: BullMQ enqueue assertions in `notes.test.ts`/`chat.test.ts` while the docker `api` container runs; an occasional native `double free` crash of a vitest worker under full-suite parallel load (re-run once).
- `pnpm lint` is now error-free — keep it that way.

### Conventions
Thin routes + service, envelope `{ data, error: null }`, `NexusError(code, status, msg)`, `.js` ESM import suffixes, French UI copy, comments explain *why*.

### References
- [Source: _bmad-output/planning-artifacts/epics.md#Story 12.2]
- [Source: _bmad-output/planning-artifacts/architecture.md#Training domain (Epic 12) — progression metrics]
- [Source: _bmad-output/planning-artifacts/prds/prd-NEXUS-2026-06-18/prd.md#FR-31, #FR-13]
- [Source: _bmad-output/implementation-artifacts/deferred-work.md — 12.1 review defer on reps = 0]
- [Source: apps/api/src/services/dashboard-service.ts, apps/web/src/components/dashboard/HabitWidget.vue]

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (claude-opus-5-5)

### Debug Log References

- `progression.ts` first imported `ExerciseTrackingType` from `@nexus/types` (a string enum, not assignable from literals) — switched to Prisma's union type, same as `workout-set-rules.ts`.
- First `listForDashboard` insertion missed its anchor (Prettier had split `get`'s signature) — re-inserted and typechecked.
- Web test targeted `EntryRow` as `<button>`; it renders `div[role="button"]`.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- Progression is a pure, unit-tested function (`lib/progression.ts`): per-set score tuples so BODYWEIGHT_REPS can tie-break on added load (assistance ranks below none); DISTANCE pace lower-is-better; 1-rep sets use the weight itself rather than Epley; failed 0-rep attempts, load-less WEIGHT_REPS sets and planned sets are ignored (closes the 12.1-review defer). One point per workout even when an exercise appears twice in a session.
- `GET /api/v1/exercises/:id/progress` reuses `toApiSet`/`toDateKey` now exported from `workout-service.ts` (ESM cycle with `exercise-service.ts` is call-time only, safe).
- Dashboard: `workoutService.listForDashboard` counts completed sets with a filtered `_count` and drops planned-only sessions; wired through the existing `settle` fallback.
- Web: `WorkoutsWidget.vue` ("Séance du jour") in the left column under Nutrition; rows open `/workouts/:id`, header `/workouts`. `summary.workouts?.today` is optional-chained on purpose so a web bundle talking to a not-yet-rebuilt API keeps rendering.
- Mobile dashboard widget intentionally left to Story 12.6 (criterion added to its epics.md entry).
- Validation: all typechecks green, lint 0 errors, web 78/78, API 323/325 (the 2 failures are the known BullMQ enqueue flake in chat/notes).

### File List

- packages/types/src/api.ts (modified)
- apps/api/src/lib/progression.ts (new)
- apps/api/src/lib/progression.test.ts (new)
- apps/api/src/routes/exercises/progress.ts (new)
- apps/api/src/routes/exercises/index.ts (modified)
- apps/api/src/services/exercise-service.ts (modified)
- apps/api/src/services/workout-service.ts (modified)
- apps/api/src/services/dashboard-service.ts (modified)
- apps/api/src/services/dashboard-service.test.ts (modified)
- apps/api/tests/integration/routes/exercises.test.ts (modified)
- apps/api/tests/integration/routes/dashboard.test.ts (modified)
- apps/web/src/components/dashboard/WorkoutsWidget.vue (new)
- apps/web/src/composables/useWorkouts.ts (modified, review patch)
- apps/web/src/views/DashboardView.vue (modified)
- apps/web/src/views/DashboardView.test.ts (modified)
- apps/web/tests/integration/dashboard-quick-capture.spec.ts (modified)
- _bmad-output/planning-artifacts/epics.md (modified — mobile dashboard widget criterion added to Story 12.6)
- _bmad-output/planning-artifacts/architecture.md (modified, review patch)
- _bmad-output/implementation-artifacts/deferred-work.md (modified)
- _bmad-output/implementation-artifacts/sprint-status.yaml (modified)

## Change Log

- 2026-09-23 — Story 12.2 implemented: exercise progression endpoint (FR-31) with pure scoring logic, dashboard `workouts.today` (FR-13 consequence) and web "Séance du jour" widget. Status → review.
- 2026-09-23 — Code review (3 read-only layers): 10 patches applied — Epley reps capped at 12, non-positive durations ignored, documented/tested tie-breaks (hold -> load, pace -> distance), deterministic ordering, dashboard exerciseCount limited to started exercises, web workout mutations invalidate the dashboard summary, French 0-plural, stronger tests (checked setup, isolated date, 3-point series, bodyweight end-to-end, default date), architecture.md pace formula fixed. 3 deferred, 13 dismissed (T2 helper names are internal; AC5 two-line row follows the shared EntryRow widget pattern; Prettier-only rewrapping; text ids make malformed ids a 404 not a 500). API 329/331 (known BullMQ flake), web 78/78. Status → done.
