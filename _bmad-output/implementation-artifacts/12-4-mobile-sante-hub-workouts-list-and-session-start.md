---
baseline_commit: 74b19dce75a66fc796dd3a8f32ee57235295b586
---

# Story 12.4: Mobile — Santé Hub workouts list and session start

Status: done

## Story

As Mel,
I want to see my past sessions and start a new one or repeat a past one,
so that starting a session at the gym takes one tap.

## Acceptance Criteria

1. **Segment.** The Santé Hub's third segment is labelled **Entraînement** and replaces `WorkoutsPlaceholder` with the workouts list; data comes from the local mirror (`training-repo.ts::listWorkouts`) — it works offline.
2. **Grouped list (DL-UX-16).** Sessions newest-first, grouped by ISO week (Monday start) under headers "CETTE SEMAINE · n séance(s)" / "SEMAINE DU 15 SEPT. · n séance(s)". Row: name, then "lun. 22 · 1 h 04 · 5 exos" (duration from startedAt→endedAt, omitted when unknown; for a session whose exercises are all DISTANCE, the summed distance "5,0 km" replaces the exercise count). Tap → the session.
3. **In-progress banner.** If a session has `startedAt` and no `endedAt`, a banner "Séance en cours · Reprendre" with its name and running duration sits on top; tap → the session. Unfinished sessions are not duplicated in the list below.
4. **Start sheet.** "+ Nouvelle séance" (header) opens a bottom sheet: **Vide** or **Refaire…** listing up to 8 most recent *finished* sessions (name · date). Choosing creates the session locally — `createWorkout` / `repeatWorkout` — under the automatic name "Séance du 23 sept." (Vide) or the source name (Refaire), dated today (local day), then navigates to it. If a session is already in progress the sheet first offers "Reprendre <nom>" instead of starting a second one.
5. **Empty & loading.** Empty: "Aucune séance. Commence ta première." + "Nouvelle séance" CTA. Loading: skeleton rows.
6. **Freshness.** The list refreshes after local training writes and after each sync run (hydration may have brought web changes); pull-to-refresh triggers `runSync()` then refetches.
7. **Session route.** `app/workouts/[id].tsx` exists and shows the session read-only (name, date, exercises with their sets via a mobile `formatWorkoutSet`) — the Active Session UI replaces it in Story 12.5. Registered in `app/_layout.tsx`.
8. Green: mobile typecheck, repo lint (mobile has no test runner — date/label helpers kept pure in `src/lib/training-format.ts`).

## Tasks / Subtasks

- [x] T1 — `src/lib/training-format.ts`: `weekStartKey`, `weekHeader(weekKey, count, today)`, `formatSessionDay`, `formatSessionDuration`, `workoutRowMeta`, `autoWorkoutName(date)`, `formatWorkoutSet` (port of apps/web/src/lib/format.ts incl. sub-km meters and the rounding fix), `isInProgress`.
- [x] T2 — `src/hooks/useTraining.ts`: `useWorkoutsList`, `useWorkoutTree(id)`, `useStartWorkout` (mutation → id), query keys under `['training', …]`, invalidation on local writes and on sync state `synced`/`idle` (via `onSyncStateChange`).
- [x] T3 — `src/components/workouts/WorkoutsSegment.tsx` (list, banner, empty, skeleton, pull-to-refresh) + `StartWorkoutSheet.tsx` (Modal bottom sheet).
- [x] T4 — `app/(tabs)/sante.tsx`: label "Entraînement", mount the segment; remove the placeholder.
- [x] T5 — `app/workouts/[id].tsx` read-only interim + Stack registration.
- [x] T6 — Validate: `pnpm --filter @nexus/mobile typecheck`, `pnpm lint`; format with the mobile Prettier options (memory: project_mobile_prettier_style).

### Review Findings

Code review 2026-09-23 (3 read-only layers). 0 decision-needed, 14 patch, 4 defer, 11 dismissed.

- [x] [Review][Patch] Double tap on Vide/Refaire creates two sessions (render-time isPending guard) — synchronous ref lock [WorkoutsSegment.tsx]
- [x] [Review][Patch] Start sheet lets a second session start while one is running; a 2nd unfinished session then vanishes (only the first banner) — sheet offers Reprendre / Terminer la séance en cours first; every unfinished session gets a banner [StartWorkoutSheet.tsx, WorkoutsSegment.tsx]
- [x] [Review][Patch] Three definitions of "finished" — web sessions (no start/end times) never offered under Refaire [StartWorkoutSheet.tsx, training-format.ts]
- [x] [Review][Patch] Query errors render as "Aucune séance" / "Séance introuvable" — error state + retry [WorkoutsSegment.tsx, app/workouts/[id].tsx]
- [x] [Review][Patch] Sync ending in 'error' (pull already applied) doesn't refresh; one sync listener per mounted hook → invalidation storms — single shared subscription, also on 'error', no refetch cancellation [useTraining.ts]
- [x] [Review][Patch] Banner elapsed time stale when a session becomes in-progress while mounted [WorkoutsSegment.tsx]
- [x] [Review][Patch] Mutation awaits the list refetch before navigating [useTraining.ts]
- [x] [Review][Patch] distanceM 0 → "NaN /km"; malformed date key crashes the segment; formatHold unrounded; 999.6 m → "1000 m" [training-format.ts, apps/web/src/lib/format.ts]
- [x] [Review][Patch] Week header of another year has no year; groupByWeek duplicates headers/keys if input isn't sorted [training-format.ts]
- [x] [Review][Patch] Cardio-only row with no completed distance shows no summary — fall back to the exercise count [training-format.ts]
- [x] [Review][Patch] Tap targets 44 < 48dp on Android ("+ Nouvelle séance") [WorkoutsSegment.tsx]
- [x] [Review][Patch] Accessibility: backdrop without role, sheet not modal for screen readers, unlabeled "+"/"Vide", Reprendre not styled when disabled [StartWorkoutSheet.tsx, WorkoutsSegment.tsx]
- [x] [Review][Patch] Duplicated plural rule; needless type import [training-format.ts, WorkoutsSegment.tsx]
- [x] [Review][Patch] EXPERIENCE.md Flow 5 names a Refaire'd session "Séance du 29 sept." — Refaire keeps the source name (code + AC4) [EXPERIENCE.md]
- [x] [Review][Defer] Swipe-down to dismiss (EXPERIENCE Interaction Primitives) — no bottom sheet in the app implements it yet (all plain RN Modal); project-wide — deferred
- [x] [Review][Defer] EntryRow's fixed 56 px height clips two-line rows at large font scales — shared component — deferred
- [x] [Review][Defer] "Today"/"CETTE SEMAINE" stale if the screen stays mounted across midnight without re-render — deferred
- [x] [Review][Defer] A session forgotten open for days keeps a "73 h" banner — needs an "unfinished since…" prompt (product) — deferred

## Dev Notes

- UX source of truth: EXPERIENCE.md (Workouts list, Start sheet, State Patterns) + DL-UX-15/16 in `.decision-log.md`. Interaction rules: no swipe, no long-press; destructive actions only behind visible buttons.
- Local-first: never call the training API from screens — only `training-repo.ts` (reads/writes) and `runSync()`; the repo already triggers sync after writes.
- Dates: `WorkoutLog.date` is the user's local day "YYYY-MM-DD" (`todayDateKey()` in `src/lib/format.ts`); build week keys from it with local-time Date math (`new Date(y, m-1, d)`), never `toISOString`.
- French labels: day "lun. 22", month "sept." — use `Intl.DateTimeFormat('fr-FR', …)` and lower-case/strip as needed; UI is French-only (PRD §6.1).
- Style: reuse `EntryRow`, `SkeletonRow`, theme tokens (`catSport` for the banner accent), header/newButton styles of `sante.tsx`.
- Previous story intelligence: repo errors (`InvalidTrainingInputError`, `MissingSetMetricError`, `DuplicateExerciseError`) are for 12.5; `repeatWorkout(fromId, date)` copies exercises/sets uncompleted; `createWorkout({ name, date })` validates the name.

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (claude-opus-5-5)

### Completion Notes List

- `src/lib/training-format.ts`: pure helpers (ISO weeks from the local date key, French headers/day/short date with fixed tables instead of Intl for Hermes consistency, auto name, elapsed/duration, row meta with cardio-only distance, week grouping, `formatWorkoutSet` ported from web incl. sub-km meters and the pace rounding fix). Verified with a throwaway tsx script (16 cases incl. Sunday → Monday, year boundary, cardio row, grouping) — mobile still has no test runner.
- `src/hooks/useTraining.ts`: local-mirror queries under `['training']`, invalidated on local writes and on every finished sync run; `useStartWorkout` (empty → auto name, repeat → `repeatWorkout`), `refreshTraining` for pull-to-refresh.
- `WorkoutsSegment` (week groups, in-progress banner ticking each minute, empty state, skeletons, pull-to-refresh) + `StartWorkoutSheet` (Reprendre first when a session is unfinished, then Vide / Refaire… with the 8 latest finished sessions).
- `sante.tsx`: segment label "Entraînement" (was "Entraînements"), placeholder and its styles removed.
- `app/workouts/[id].tsx`: interim read-only session view, registered in the root Stack; replaced by the Active Session in 12.5.
- Validation: mobile typecheck, lint 0 errors, local Metro Android bundle OK (1975 modules). Not run on a device.

### File List

- apps/mobile/src/lib/training-format.ts (new)
- apps/mobile/src/hooks/useTraining.ts (new)
- apps/mobile/src/components/workouts/WorkoutsSegment.tsx (new)
- apps/mobile/src/components/workouts/StartWorkoutSheet.tsx (new)
- apps/mobile/app/workouts/[id].tsx (new)
- apps/mobile/app/(tabs)/sante.tsx (modified)
- apps/mobile/app/_layout.tsx (modified)
- apps/web/src/lib/format.ts (modified, review patch — zero distance, hold rounding)
- _bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-06-18/EXPERIENCE.md (modified, review patch — Refaire keeps the source name, sheet never starts a 2nd session)
- _bmad-output/implementation-artifacts/deferred-work.md (modified)
- _bmad-output/implementation-artifacts/sprint-status.yaml (modified)

## Change Log

- 2026-09-23 — Story 12.4 implemented: Entraînement segment (week-grouped list, in-progress banner, start sheet with Vide/Refaire/Reprendre), local training hooks, interim session route. Status → review.
- 2026-09-23 — Code review (3 read-only layers): 14 patches applied — synchronous start lock (no double session), the start sheet only offers Reprendre / Terminer « … » while a session is unfinished, one banner per unfinished session, a single definition of finished (web sessions repeatable), error states with retry, one shared sync listener refreshing after every run incl. 'error', resynced banner clock, tolerant date parsing, year in older week headers, order-independent week grouping, zero-distance / rounding fixes (mobile + web), cardio row fallback, 48dp targets, screen-reader roles/labels/modal. 4 deferred, 11 dismissed. Typecheck, lint, web 78/78, Android bundle OK. Not run on a device. Status → done.
