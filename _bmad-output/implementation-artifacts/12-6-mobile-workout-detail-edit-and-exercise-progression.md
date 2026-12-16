---
baseline_commit: 8b55f2d
---

# Story 12.6: Mobile — Workout detail/edit and exercise progression

Status: done

## Story

As Mel, I want to review, correct, or delete a past session and see an exercise's progression, so that my history stays accurate and motivating.

## Acceptance Criteria

1. A finished session opens as **Workout Detail**: exercises and completed sets, effort/note/soreness line, **Modifier** (header, switches the same screen to the editor) and **Supprimer** (confirm dialog).
2. The mobile Dashboard shows an **Entraînement** card: "Nouvelle séance" and "Refaire <last session>", or "Reprendre <session>" while one is unfinished (DL-UX-16).
3. Tapping an exercise name (detail) or 📈 (editor) opens **Exercise Progression**: a chart of the FR-31 metric over time (react-native-svg) and the per-session history (tap → that session).
4. Works offline.

## Decisions (Mel asked not to be interrupted — recorded here)

- **Progression computed locally** from the WatermelonDB training mirror with a port of `apps/api/src/lib/progression.ts` (same pattern as `training-format.ts` porting the web formatter), instead of "last fetched chart + « Données de la dernière synchro »": always current, offline by construction, no cache to manage.
- **Detail = the session screen in read mode** (finished sessions), not a second screen: one place for a session, "Modifier" flips to the editor already built in 12.5.
- **Dashboard card, not an addable/removable widget:** the mobile dashboard has no widget stack (fixed sections); add/remove applies to the web dashboard (12.7).

## Tasks

- [x] T1 `src/lib/progression.ts` (port) + `trainingRepo.exerciseHistory(exerciseId)`
- [x] T2 `src/components/workouts/ProgressChart.tsx` + `app/exercises/[id].tsx`
- [x] T3 read mode in `app/workouts/[id].tsx` (+ Modifier/Terminé), 📈 wired in ExerciseRow
- [x] T4 Dashboard « Entraînement » card
- [x] T5 typecheck, lint, helper check, Android bundle

### Review Findings

Code review 2026-09-23 (one combined read-only layer). 10 patch, 1 defer.

- [x] [Review][Patch] Dashboard card missing offline / while loading / on error (early returns before it) — rendered in every branch [app/(tabs)/index.tsx, TrainingCard.tsx]
- [x] [Review][Patch] Created-but-not-started session not treated as unfinished → "Refaire" of the copy, duplicates pile up — shared `isNotStartedToday` [training-format.ts, TrainingCard.tsx, app/workouts/[id].tsx]
- [x] [Review][Patch] Card buttons active before the list loaded; read error swallowed [TrainingCard.tsx]
- [x] [Review][Patch] Read mode still let the name, times and effort line be edited — gated on Modifier [app/workouts/[id].tsx]
- [x] [Review][Patch] "OK" silently ignored with an invalid value; unhandled rejection [app/workouts/[id].tsx]
- [x] [Review][Patch] Pace chart "min" label showed the slowest pace — "moins bon" [ProgressChart.tsx]
- [x] [Review][Patch] Flat series / single point drawn on the "worst" edge; "1 séances" [ProgressChart.tsx]
- [x] [Review][Patch] Per-exercise note (written on the web) not shown in Detail [app/workouts/[id].tsx]
- [x] [Review][Patch] `exercises/[id]` outside the authenticated `Stack.Protected` group [app/_layout.tsx]
- [x] [Review][Patch] "1 reps" [progression.ts]
- [x] [Review][Defer] Session ↔ progression round trips stack duplicate screens (plain `router.push`) — deferred

## Dev Agent Record

### Completion Notes

- Progression port checked with a throwaway script against the API's cases (Epley cap, single rep, planned sets ignored, best pace, bodyweight tie-break, formatting): 5/5.
- Mobile typecheck and lint clean; Android bundle OK.
- Review: one combined read-only agent (3 lenses) instead of three, to spare Mel's token budget.

### File List

- apps/mobile/src/lib/progression.ts (new — port of the API's FR-31 logic + value formatting)
- apps/mobile/src/offline/training-repo.ts (exerciseHistory)
- apps/mobile/src/components/workouts/ProgressChart.tsx (new)
- apps/mobile/app/exercises/[id].tsx (new — Exercise Progression)
- apps/mobile/app/workouts/[id].tsx (read mode, Modifier/OK, 📈 wired)
- apps/mobile/src/components/workouts/TrainingCard.tsx (new)
- apps/mobile/app/(tabs)/index.tsx (TrainingCard)

### Change Log

- 2026-09-23 — Implemented (read-mode detail, local progression, dashboard card). Status → review.
- 2026-09-23 — Code review: 10 patches applied, 1 deferred. Status → done.
