---
baseline_commit: 9d5e0b6c890b5489f3a936b18f78a07d3b1163c6
---

# Story 15.8: Organisation & Compte screens, accessibility and consistency pass

Status: done

## Story

As Mel,
I want the Menu destinations (Calendrier, Habitudes, Personnes, Profil, Réglages) to look like the rest of v2, and the whole app to be consistent, readable in both modes and usable with TalkBack,
so that the redesign feels finished everywhere, not only on the new spaces (Epic 15 closure).

## Acceptance Criteria

1. **Réglages order (EXPERIENCE.md → Surface inventory):** Apparence · Santé connectée · Adresse du serveur NEXUS, each under an uppercase group title (11/700, letter-spacing, `inkSecondary`) — "APPARENCE", "SANTÉ CONNECTÉE", "SERVEUR"; the server field + "Enregistrer" (primary, 48 dp) in the last section.
2. **Organisation screens:** Calendrier — month navigation arrows as outline chevron icons (48 dp buttons, "Mois précédent" / "Mois suivant"), orange text → `accentText`; Habitudes — "Nouvelle habitude" as a primary button (48 dp) and rows keeping the habit's own colour for its check (data); Personnes — "Nouveau" header action in `accentText`, list rows unchanged otherwise. Profil — section titles in the uppercase group-title style. No behaviour change on any of these screens.
3. **Sheet backdrops:** every bottom-sheet / modal backdrop uses `theme.colors.scrim` instead of hardcoded `rgba(0,0,0,0.3|0.4)` (22 files). The barcode scanner's camera overlay (`rgba(0,0,0,0.6)` and `#000000` behind the camera) stays — it is part of the camera view, not a sheet scrim.
4. **Orange as text:** the remaining `accent`-coloured texts become `accentText` (calendar arrows/retry, `RestChoice` "OK", `ExercisePickerSheet` create lines); `grep` for `color: theme.colors.accent }` on text finds only graphic uses (clarity dots, filled star).
5. **Font scale:** `EntryRow` uses `minHeight` instead of a fixed `height` so rows grow with the OS font size instead of clipping text (HabitRow keeps its 64 minimum).
6. **Light-mode contrast (15.3 deferral):** the Poids tile delta "toward goal" uses a text-safe green in light mode — new token `successText` (dark = `success`, light ≥ 4.5:1 on `surfaceOverlay` #F1ECE4) used for small green text (Poids delta, Nutrition targets check); `success` stays for graphics (sync dot, goal line).
7. **TalkBack spot-check (code level):** bottom tabs, sync dot, Accueil tiles (+ "Changer de mesure" action), segmented controls, measure pill, compose field, meal "+", "Refaire", exercise edit, Menu tiles — each has a role and a French label; list the check in Completion Notes.
8. **Final sweep:** no `cat*`, no raw hex outside `src/theme/` except the two kept on purpose (HabitFormModal default colour = data, barcode camera black), no UI emoji, no "vous".
9. **Native build for Mel's test:** local Android build (`prebuild --clean` + `gradlew assembleDebug`, per the project memory) including 15.1's `expo-system-ui` / `userInterfaceStyle` and the 15.1-review dark splash; APK ready to install.
10. `tsc` clean; Prettier only on Prettier-clean / new files; bundle OK.

## Tasks / Subtasks

- [x] T1 — Réglages order + group titles; Profil titles. (AC 1, 2)
- [x] T2 — Calendrier arrows/colours; Habitudes button; Personnes action. (AC 2, 4)
- [x] T3 — `scrim` in the 22 backdrops. (AC 3)
- [x] T4 — `EntryRow` minHeight. (AC 5)
- [x] T5 — `successText` token + uses. (AC 6)
- [x] T6 — TalkBack spot-check + final sweep greps. (AC 7, 8)
- [x] T7 — tsc, bundle, local Android build. (AC 9, 10)

## Dev Notes

- Sources: EXPERIENCE.md (Surface inventory: Réglages sections; Accessibility Floor), DESIGN.md (Colors: measured contrast; group-title typography), deferred items recorded in the reviews of 15.1 (scrim, accent text), 15.3 (light green delta).
- Files with backdrops: see the grep in the story creation log (`rgba(0,0,0,0.3|0.4)` under app/ and src/).
- `EntryRow` is used by 9 screens — `minHeight` keeps the same look at default font size.

## Code Review (1 read-only reviewer: bugs + AC — 2026-09-24)

No blocking defect; backdrop conversions, `withSyncDot`, EntryRow and `successText` verified.

**Fixed:**
- [x] Two small green texts in `WeightChart` ("Objectif : X kg" legend, empty-state target) still used `success` → `successText` (the goal line stroke keeps `success`).
- [x] Réglages spacing: "SERVEUR" had no top margin; the SANTÉ CONNECTÉE title had a double bottom gap → aligned.
- [x] Two not-Prettier-clean sheets (`IngredientPickerSheet`, `RecipePortionsSheet`): stray comma and a >120 backdrop line fixed by hand.
- [x] **Build fix (found by T7, root cause in the 15.1 review):** the `expo-splash-screen` plugin was configured with a background colour only, so the generated theme referenced a `splashscreen_logo` drawable that was never generated → "Android resource linking failed". The plugin now gets `image: ./assets/splash-icon.png`, `imageWidth: 200`, `resizeMode: contain`, graphite background in light and dark.

**Info for Mel's device check:** the `scrim` token (DESIGN.md, `#00000099`) dims to 60 % where the old backdrops dimmed 30–40 % — intended by the token, worth a look.

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (claude-opus-5-5) — bmad-dev-story, 2026-09-24

### Debug Log References

- Contrast computed (WCAG): `successText` light #2E7440 = 4.84:1 on surfaceOverlay #F1ECE4, 5.33:1 on bg (success #348144 was 4.09 / 4.50).
- Final sweep greps: `cat*` 0; raw hex outside src/theme = 2 kept on purpose (HabitFormModal default colour = data; barcode camera black); UI emoji 0; "vous" 0; `accent` as text 0 (graphic uses only).
- `tsc` exit 0; Android bundle 3912 modules; Prettier applied only to files that were Prettier-clean at HEAD (19) + the new one; 15 left as is.
- Local Android build: `prebuild --clean` + `gradlew assembleDebug` — 1st run failed on the splash drawable (fixed in the review commit), 2nd run's Gradle daemon was OOM-killed (WSL memory), resumed without clean → BUILD SUCCESSFUL in 4m 14s, `android/app/build/outputs/apk/debug/app-debug.apk`.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- Réglages: APPARENCE · SANTÉ CONNECTÉE · SERVEUR (uppercase group titles), "Enregistrer" 48 dp. Profil section titles in the group-title style.
- Calendrier: month arrows = outline chevrons in 48 dp buttons ("Mois précédent/suivant"), retry in `accentText`. Habitudes: "Nouvelle habitude" 48 dp primary. Personnes: "Nouveau" 48 dp.
- **Sync dot kept on custom headers:** Personnes and the session screen set their own `headerRight`, which replaced the root one (the dot disappeared there, against DL-V2-24) → `withSyncDot(render)` (`src/components/ui/HeaderRight.tsx`) keeps the screen's action + the dot.
- 22 sheet backdrops → `theme.colors.scrim` (barcode camera overlay kept).
- Remaining orange texts → `accentText` (calendar, `RestChoice` "OK", `ExercisePickerSheet` create lines).
- `EntryRow` uses `minHeight` (rows grow with the OS font size).
- `successText` token (light #2E7440) for small green text: Poids delta, Nutrition targets check; `success` kept for graphics.
- TalkBack spot-check (code): tabs (navigator labels), sync dot (state label), Accueil tiles (spoken summaries + "Changer de mesure" action), segmented controls (tablist/tab + selected), measure pill (radio), compose field ("Nouvelle note…" / "Dicter une note"), meal "+" ("Ajouter au déjeuner / à la collation"), "Refaire {séance}", "Modifier {exercice}", Menu tiles (their label), Esprit "Rechercher".
- **Not verified by me:** the on-device pass — this is where Mel's full test of Epic 15 happens.

### File List

- apps/mobile/app/calendar/index.tsx
- apps/mobile/app/dreams/new.tsx
- apps/mobile/app/habits/index.tsx
- apps/mobile/app/people/index.tsx
- apps/mobile/app/profile.tsx
- apps/mobile/app/settings/index.tsx
- apps/mobile/app/widget-capture.tsx
- apps/mobile/app/widget-new-event.tsx
- apps/mobile/app/workouts/[id].tsx
- apps/mobile/src/components/accueil/PoidsTile.tsx
- apps/mobile/src/components/calendar/EventFormModal.tsx
- apps/mobile/src/components/capture/CaptureSheet.tsx
- apps/mobile/src/components/capture/DreamEditModal.tsx
- apps/mobile/src/components/capture/NoteEditModal.tsx
- apps/mobile/src/components/graph/GraphEntryDetailSheet.tsx
- apps/mobile/src/components/habits/HabitFormModal.tsx
- apps/mobile/src/components/health/WeightLogEditModal.tsx
- apps/mobile/src/components/nutrition/IngredientPickerSheet.tsx
- apps/mobile/src/components/nutrition/MealEntryEditModal.tsx
- apps/mobile/src/components/nutrition/NutritionTargetsSheet.tsx
- apps/mobile/src/components/nutrition/QuantitySheet.tsx
- apps/mobile/src/components/nutrition/RecipePortionsSheet.tsx
- apps/mobile/src/components/people/MentionPicker.tsx
- apps/mobile/src/components/settings/HealthConnectSection.tsx
- apps/mobile/src/components/ui/EntryRow.tsx
- (new) apps/mobile/src/components/ui/HeaderRight.tsx
- apps/mobile/src/components/ui/Icon.tsx
- apps/mobile/src/components/workouts/ExerciseMenuSheet.tsx
- apps/mobile/src/components/workouts/ExercisePickerSheet.tsx
- apps/mobile/src/components/workouts/FinishWorkoutSheet.tsx
- apps/mobile/src/components/workouts/RestChoice.tsx
- apps/mobile/src/components/workouts/StartWorkoutSheet.tsx
- apps/mobile/src/components/workouts/TransitionRestSheet.tsx
- apps/mobile/src/components/workouts/WorkoutTimesSheet.tsx
- apps/mobile/src/theme/tokens.ts
- _bmad-output/implementation-artifacts/15-8-organisation-compte-accessibility-consistency-pass.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

## Change Log

- 2026-09-24 — Story 15.8 implemented: Organisation/Compte screens aligned, sync dot on custom headers, scrim backdrops, accentText sweep, EntryRow font scale, successText, final sweep.
- 2026-09-24 — Code review: 3 findings fixed + splash plugin build fix; scrim dimming flagged for the device check.
- 2026-09-24 — Local Android build successful. Status → done. Epic 15 done, awaiting Mel's device test.
