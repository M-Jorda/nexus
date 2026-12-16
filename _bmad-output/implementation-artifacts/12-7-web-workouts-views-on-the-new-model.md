---
baseline_commit: 7de0d4b
---

# Story 12.7: Web — Workouts views on the new model

Status: done

## Story

As Mel, I want the web workouts pages to use the same model, so that I can review and edit my training comfortably on the PC.

## Acceptance Criteria

1. Workouts list: date, name, exercise count and duration per session.
2. Session detail, when edited: exercises and sets per tracking type can be added, reordered, edited and deleted, saved through the full-tree `PUT` with `expectedUpdatedAt` and the rows' ids (id-preserving PUT, so phone edits and sync keep working); a 409 is surfaced as a reload prompt.
3. Clicking an exercise opens `ExerciseProgressView` (chart from `GET /exercises/:id/progress` + per-session list).
4. Catalog management (`/exercises`): add, rename, change rest, archive/unarchive; archived exercises disappear from pickers but stay in history.

## Decisions (no questions to Mel — recorded here)

- Chart as a small inline SVG component (the web has no chart library; same approach as mobile's ProgressChart) — no new dependency.
- Reorder with ↑/↓ buttons (keyboard-accessible), not drag and drop.
- Shared types gain `id?` on `WorkoutExerciseInput` / `WorkoutSetInput` (the API already accepts it).

## Tasks

- [x] T1 types `id?`; `exercises.api.ts`; `useExercises.ts`; format helpers (`workoutMeta`, `parseClock`) + tests
- [x] T2 WorkoutsView rows (meta) + link to the catalog
- [x] T3 `WorkoutTreeEditor.vue` + WorkoutDetailView edit mode (PUT with ids + expectedUpdatedAt, conflict prompt), exercise links
- [x] T4 `ProgressChart.vue` + `ExerciseProgressView.vue` (/exercises/:id)
- [x] T5 `ExerciseCatalogView.vue` (/exercises)
- [x] T6 typecheck, lint, tests, build

### Review Findings

Code review 2026-09-23 (one combined read-only layer). 10 patch, 0 defer.

- [x] [Review][Patch] Every web save erased RPE (not in the draft; the PUT replaces rows) — kept through the draft [WorkoutTreeEditor.vue]
- [x] [Review][Patch] `expectedUpdatedAt` read from the live prop — a focus refetch let a stale draft overwrite phone edits without a 409; now captured with the draft [WorkoutTreeEditor.vue]
- [x] [Review][Patch] Every 400 showed one wrong message; INVALID_TREE_ID (row deleted elsewhere) now → conflict/reload, EXERCISE_NOT_FOUND explained [WorkoutTreeEditor.vue]
- [x] [Review][Patch] API bounds / completed-set required metric not checked client-side — per-exercise errors [WorkoutTreeEditor.vue]
- [x] [Review][Patch] Distances rounded to the metre on load, rewritten on every save — exact round-trip [WorkoutTreeEditor.vue]
- [x] [Review][Patch] Reload after a failed refetch rebuilt the same stale draft [WorkoutDetailView.vue]
- [x] [Review][Patch] Sets couldn't be reordered (AC2) — ↑/↓ per set [WorkoutTreeEditor.vue]
- [x] [Review][Patch] Catalog: refused rename/rest left the rejected text in the field; non-409 errors shown as "Valeur impossible." [ExerciseCatalogView.vue]
- [x] [Review][Patch] Progression not invalidated after a session edit/delete [useWorkouts.ts]
- [x] [Review][Patch] Values of fields the type doesn't use dropped (only rpe mattered — covered above)

## Dev Agent Record

### Completion Notes

- Web: vue-tsc clean, 83/83 tests (13 in format.test.ts incl. new workoutMeta / parseClock / clockText / parseDecimalFr cases), production build OK. ESLint has no Vue config (only .ts files linted — clean).
- API and mobile typecheck clean after the shared-types change (`id?`).
- Review: one combined read-only agent (3 lenses), to spare Mel's budget.

### File List

- packages/types/src/api.ts (`id?` on WorkoutExerciseInput / WorkoutSetInput)
- apps/web/src/api/exercises.api.ts (new)
- apps/web/src/composables/useExercises.ts (new)
- apps/web/src/lib/format.ts, format.test.ts (workoutMeta, parseClock, clockText, parseDecimalFr, formatMetricValue, METRIC_LABELS)
- apps/web/src/views/WorkoutsView.vue (row meta, catalog link)
- apps/web/src/components/workouts/WorkoutTreeEditor.vue (new)
- apps/web/src/views/WorkoutDetailView.vue (Modifier → editor, conflict reload, exercise links, effort/note/soreness line)
- apps/web/src/components/workouts/ProgressChart.vue (new)
- apps/web/src/views/ExerciseProgressView.vue (new)
- apps/web/src/views/ExerciseCatalogView.vue (new)
- apps/web/src/router/index.ts (/exercises, /exercises/:id)

### Change Log

- 2026-09-23 — Implemented. Status → review.
- 2026-09-23 — Code review: 10 patches applied. Status → done.
