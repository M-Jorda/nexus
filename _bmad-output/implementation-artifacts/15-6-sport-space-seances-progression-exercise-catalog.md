---
baseline_commit: 01902d782ee490df4cbc46a730183f7c6affcd8b
---

# Story 15.6: Sport space — Séances · Progression, exercise catalog on mobile

Status: done

## Story

As Mel,
I want Sport → Séances to start or redo a session in one tap and Sport → Progression to be the single home of my exercises — their progression and the catalog I can now manage on my phone —
so that training lives in one place and I no longer need the web to add, rename or archive an exercise (DL-V2-18, key-screens-1).

## Acceptance Criteria

1. **Séances (key-screens-1 → Sport → Séances):** under the sub-tabs, a full-width **primary large** button "▶ Démarrer une séance" (`accent`, `accentForeground`, 15 px, play icon, ≥ 48 dp) opening the existing start sheet (start empty / repeat / resume / finish-in-progress unchanged); then the "Volume par séance" card (15.4); running-session banners (unchanged behaviour); then the history grouped by week with **uppercase group titles** "CETTE SEMAINE · 2 SÉANCES" (other weeks keep their existing label + count). The old "Entraînement" title row and "+ Nouvelle séance" link are removed.
2. **Session rows (DESIGN.md → List row):** name bold; meta line muted "lun. 22 · 1 h 04 · 5 exos" (existing `workoutRowMeta`) with the effort dot + value appended when set; right column: the session volume ("10 300 kg", from `sessionVolume`, hidden when 0) over **"Refaire"** in `accentText` — a separate 48 dp button that repeats that session (same path as the sheet's repeat, including the in-progress guard). Row tap → session detail (unchanged).
3. **Progression = catalog + progression:** header row "+ Nouvel exercice" (`accentText`); the active exercises A→Z; each row: name, tracking type in muted text ("Charge × reps", "Poids du corps", "Durée", "Distance"), chart icon → `/exercises/[id]` (row tap); an edit button (pencil, 48 dp) opens the **exercise sheet**. Below, a collapsed "Archivés (n)" section listing archived exercises (tap → sheet with "Désarchiver").
4. **Exercise sheet** (bottom sheet, create + edit): name (required, trimmed, 1–100 chars, unique case/accent-insensitively among non-deleted exercises — show "Un exercice porte déjà ce nom." inline), tracking type (4 radio options; **locked** with a muted note "Type verrouillé : l'exercice a déjà des séries." when the exercise has any set), rest between sets (seconds, optional, 0–3600, reuse the existing duration input if one exists), "Archiver" / "Désarchiver" (edit only, with a confirm Alert for archive: "Il n'apparaîtra plus dans le sélecteur ; son historique est conservé."). Save disabled while invalid or saving.
5. **Offline & sync:** create/edit/archive work offline through the local repo and sync like other training records (exercise entity already synced since Epic 12). New `trainingRepo.updateExercise(id, { name?, trackingType?, restSeconds?, archived? })` following `createExercise` / `setExerciseRest` (name key uniqueness, `touch`, `afterWrite`), plus `trainingRepo.exerciseHasSets(id)`. React Query training keys invalidated after writes so the picker, the list and progression refresh.
6. **Single home of progression:** Progression is reached from Sport → Progression and from inside a session (the existing chart button on an exercise row). No other entry point is added.
7. French, "tu", colors via tokens, `accentText` for orange text, TalkBack labels ("Modifier Squat", "Refaire Push", radio roles on tracking types), ≥ 48 dp targets.
8. `tsc` clean; Prettier only on new files and Prettier-clean files; Android bundle OK. JS only.

## Tasks / Subtasks

- [x] T1 — `training-repo.ts`: `updateExercise`, `exerciseHasSets`; hook(s) in `useTraining.ts` (`useSaveExercise` create/update with invalidation). (AC 4, 5)
- [x] T2 — `src/components/sport/ExerciseSheet.tsx` (create/edit). (AC 4)
- [x] T3 — `ExerciseListPane` → catalog: "+ Nouvel exercice", rows with type + edit, archived section. (AC 3, 6)
- [x] T4 — `WorkoutsSegment`: start button, week titles, row right column with volume + "Refaire". (AC 1, 2)
- [x] T5 — Verify. (AC 7, 8)

## Dev Notes

- Sources: key-screens-1 (Sport → Séances), DESIGN.md (Buttons: primary large; List row), EXPERIENCE.md (Surface inventory: start/redo, history, progression "one home", exercise catalog brought to mobile), DL-V2-18.
- Existing: `trainingRepo.createExercise` (throws `DuplicateExerciseError`), `setExerciseRest`, `listExercises({ includeArchived })`, `toNameKey`, `cleanName`, `assertNumber`, `findAlive`, `touch`, `afterWrite`; `ExercisePickerSheet` (inline create + tracking-type labels — reuse its labels), `WorkoutsSegment` (`start({ kind: 'repeat', fromWorkoutId })`, `groupByWeek`, `workoutRowMeta`, `effortTone`), `sessionVolume` (15.4).
- Server contract: `PUT /exercises/:id` accepts rename / trackingType / restSeconds / archive (web uses it); the sync pushes the local record — check `training-sync-plan.ts` maps `name`, `tracking_type`, `rest_seconds`, `archived_at`.

## Code Review (1 read-only reviewer: bugs + edge cases + AC — 2026-09-24)

No crash or data-loss defect. AC 3 and 7 partial before fixes.

**Fixed:**
- [x] "Refaire" was a button nested in the row button (unreachable / merged for screen readers) → `EntryRow` gains `aside` (rendered beside the row button, same hairline); Séances rows use it; "Refaire" min width 48.
- [x] Type radios usable before the lock check answered (then a generic error) → disabled until `exerciseHasSets` resolves; a lock rejection reads "Type verrouillé : l'exercice a déjà été utilisé dans une séance." (`err.field === 'trackingType'`).
- [x] Archive also saved pending form edits and silently did nothing with an empty name → archive / unarchive send the stored values only.
- [x] Every save error showed under the name → only the duplicate-name error there; others above "Enregistrer".
- [x] Lock note said "a déjà des séries" while the check counts sessions using the exercise → "déjà été utilisé dans une séance" (matches the server's `EXERCISE_IN_USE` rule).
- [x] Archived rows opened the progression → they open the sheet (Désarchiver).

**Decision — tracking-type labels:** AC 3 listed "Charge × reps / Poids du corps / Durée / Distance", but the Dev Notes said to reuse the picker's labels. The existing labels ("Muscu / Poids du corps / Gainage / durée / Cardio", used in sessions since Epic 12) are kept so Mel sees the same words everywhere.

**Known limit:** the phone's lock check sees local sessions only; a use added on the web and not yet synced is caught by the server (`EXERCISE_IN_USE`, shown as the lock message on next sync).

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (claude-opus-5-5) — bmad-dev-story, 2026-09-24

### Debug Log References

- Server contract checked: `training-sync.ts::applyExercise` upserts name / trackingType / restSeconds / archived, refuses a trackingType change once used (`EXERCISE_IN_USE`) and suffixes clashing names "(2)"; the mobile sync plan already sends those four fields.
- `tsc` exit 0; Android bundle OK. JS only.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- `training-repo.ts`: `exerciseHasSets(id)` (alive workout_exercises referencing it) and `updateExercise(id, { name?, trackingType?, restSeconds?, archived? })` — trimmed/NFC name 1–100, unique name key excluding itself (`DuplicateExerciseError`), tracking type change refused when used (same rule as the server), archive keeps the original date, `touch` + `afterWrite` (sync). `useSaveExercise()` hook (create or update, invalidates training queries).
- `src/lib/exercise-types.ts`: `TRACKING_CHOICES` (moved out of `ExercisePickerSheet`, now imported there) + `trackingLabel`.
- `ExerciseSheet` (create/edit): name with inline "Un exercice porte déjà ce nom.", 4 tracking-type radios (locked with a note when the exercise has sets; a new exercise takes the type's default rest), `RestChoice` for the rest, Enregistrer, Archiver (confirm) / Désarchiver; keyboard via `useKeyboardOverlap`.
- Sport → Progression = catalog: "+ Nouvel exercice", active exercises A→Z with type, row → `/exercises/[id]`, pencil (48 dp) → sheet, collapsible "ARCHIVÉS (n)".
- Sport → Séances: "▶ Démarrer une séance" primary large button (opens the start sheet) replacing the "Entraînement" title + link; rows show the effort in the meta line and a right column with the session volume + "Refaire" (repeats directly; opens the start sheet when a session is still running). Week titles were already uppercase.
- Progression entry points: Sport → Progression and the in-session chart button (unchanged) — nothing added.
- **Not verified by me:** on device (Mel).

### File List

- apps/mobile/src/components/sport/ExerciseListPane.tsx
- (new) apps/mobile/src/components/sport/ExerciseSheet.tsx
- apps/mobile/src/components/workouts/ExercisePickerSheet.tsx
- apps/mobile/src/components/workouts/WorkoutsSegment.tsx
- apps/mobile/src/hooks/useTraining.ts
- (new) apps/mobile/src/lib/exercise-types.ts
- apps/mobile/src/offline/training-repo.ts
- _bmad-output/implementation-artifacts/15-6-sport-space-seances-progression-exercise-catalog.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

## Change Log

- 2026-09-24 — Story 15.6 implemented: Séances start button + redo, exercise catalog managed on mobile (Progression).
- 2026-09-24 — Code review: 6 findings fixed (Refaire a11y via EntryRow aside, lock check/errors, archive-only, archived row), labels decision recorded. Status → done.
