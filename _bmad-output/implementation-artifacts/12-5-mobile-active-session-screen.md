---
baseline_commit: c8d2f349ac06d0af1516e78c4728a49358054bb2
---

# Story 12.5: Mobile — Active session screen

Status: done

## Story

As Mel,
I want a fast, reliable logging screen during my session,
so that logging never gets in the way of training.

## Acceptance Criteria

1. **Layout (DL-UX-15).** `app/workouts/[id].tsx` becomes the Active Session: header with the session name (tap → rename inline), running stopwatch (unfinished sessions only) and **Terminer**; a collapsible list of exercise rows — header "Nom · n/N séries" (✓ when all checked) + ⋯ menu; **several rows can be open at once**; on entry the first unfinished exercise is open `[ASSUMPTION DL-UX-15]`; "+ Ajouter un exercice" at the end; screen kept awake (`useKeepAwake`) while the session is unfinished.
2. **Set rows.** Fields per tracking type: WEIGHT_REPS reps + kg · BODYWEIGHT_REPS reps + load with a ± toggle (lest / assistance) · DURATION durée (mm:ss) + hold stopwatch ▶/■ · DISTANCE km + durée (+ D+ m). A "préc. …" reference from `previousPerformance(exerciseId, workoutId)` (same set rank). Values are committed on blur; the check circle commits pending edits then toggles `setCompleted`. Errors show inline under the row with the EXPERIENCE.md microcopy (`MissingSetMetricError` → "Indique les reps d'abord." / "Indique la durée d'abord." / "Indique la distance et la durée d'abord."; `InvalidTrainingInputError` → "Valeur impossible.").
3. **Adding sets/exercises.** "+ Série" copies the last set's values (unchecked). A newly added exercise gets one set pre-filled from the previous performance's first set (or empty). ⋯ menu: **Durée de repos…** (presets 0/30/60/90/120/180 s, saved on the exercise), **Retirer la dernière série** `[ASSUMPTION]`, **Retirer l'exercice** (confirm dialog).
4. **Exercise picker.** Bottom sheet: search, then **recent** exercises (most recently used first, max 8), then the full catalog A→Z; no match → "Créer « … »" asking the tracking type (Muscu · Poids du corps · Gainage/Durée · Cardio); `DuplicateExerciseError` → "« X » existe déjà." + **Utiliser**.
5. **Rest timer.** Checking a set starts a countdown with the exercise's `restSeconds` (none when null/0, e.g. cardio) in a bottom bar: remaining time, **+15 s**, **Passer**. Computed from an end timestamp (survives backgrounding/locking). At zero, while the app is in the foreground, a short sound plays **respecting silent mode** (`setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'duckOthers' })` right before playing), then the bar shows "Repos terminé." for 3 s. No vibration, no notification (background sound deferred, see deferred-work.md).
6. **Finish sheet.** "Terminer" → duration (from startedAt), effort 1–10 (optional, tap again to clear), note (optional, ≤ 2000) → **Enregistrer** → `finishWorkout` → back to the list. Invalid input → inline message.
7. **Offline & sync.** Every change goes through `training-repo.ts` (local, syncs later); the screen re-reads the tree after each write.
8. **Voice recorder audio mode.** `VoiceRecorder` sets its own recording audio mode when a recording starts (not on mount), so the global mode no longer forces playback in silent mode.
9. Green: mobile typecheck, lint, local Android bundle. Pure parsing helpers (durations, km, kg) verified by script.

## Tasks / Subtasks

- [x] T1 — Pure helpers in `src/lib/training-format.ts`: `parseDurationInput` (digits-only: last two digits are seconds, "130" → 90 s; also "m:ss"/"h:mm:ss"), `formatDurationInput`, `parseDecimal` (comma or dot), `formatDecimalInput`, `previousLabel(set, trackingType)`.
- [x] T2 — Repo additions (`training-repo.ts`): `updateWorkoutInfo(id, { name?, note?, perceivedEffort? })`, `setExerciseRest(exerciseId, seconds | null)`, `listRecentExerciseIds(limit)`; each validated and marking rows for sync.
- [x] T3 — Sound asset `assets/sounds/rest-end.wav` (generated two-tone beep, ~0.4 s) + `src/lib/rest-sound.ts` (mode-then-play, never throws).
- [x] T4 — Components in `src/components/workouts/`: `SetRow`, `ExerciseRow`, `ExercisePickerSheet`, `RestTimerBar`, `FinishWorkoutSheet`, `ExerciseMenuSheet`, `useSessionClock`.
- [x] T5 — Screen `app/workouts/[id].tsx` assembling them (keep awake while unfinished).
- [x] T6 — `VoiceRecorder.tsx`: move `setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true })` into `startRecording`.
- [x] T7 — Validate (typecheck, lint, bundle, helper script); mobile Prettier options.

### Review Findings

Code review 2026-09-23 (3 read-only layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor). 0 decision-needed, 17 patch, 10 defer, 11 dismissed.

- [x] [Review][Patch] "Repos terminé." never cleared — inline `onDone` re-armed the 3 s timeout on every 1 s clock render; `onDone` now read through a ref [RestTimerBar.tsx]
- [x] [Review][Patch] A previous rest's done-timeout could cancel the next rest — "finished" state keyed by `endsAt` [RestTimerBar.tsx]
- [x] [Review][Patch] Rest beep never played on iOS — expo-audio throws for `playsInSilentMode:false` + `duckOthers` (AudioUtils.swift:179); iOS mixes, Android ducks [rest-sound.ts]
- [x] [Review][Patch] Late beep when coming back from lock/background — only within 2 s of the end; "Repos terminé." announced (iOS too), live region no longer chatters every second [RestTimerBar.tsx]
- [x] [Review][Patch] Typed values lost without a blur (collapse, back, "Terminer" from the header) — per-row dirty flag, flush on unmount, screen-level flush registry before "+ Série" and "Terminer" (which also saves a pending name) [SetRow.tsx, ExerciseRow.tsx, app/workouts/[id].tsx]
- [x] [Review][Patch] "+ Série" copied stale stored values — flushes then re-reads the tree [app/workouts/[id].tsx]
- [x] [Review][Patch] A blur rewrote display-rounded values (synced 5123 m → 5120 m) — compared against the stored value as displayed [SetRow.tsx]
- [x] [Review][Patch] Refetch overwrote refused/pending text and reset the ± sign with an empty load; stale-`set` diff skipped quick reverts; check + blur double-wrote — serialized commit queue with a stored baseline [SetRow.tsx]
- [x] [Review][Patch] Unchecking skipped pending edits; rest timer kept running after an uncheck; rest start waited for the refetch [SetRow.tsx, app/workouts/[id].tsx]
- [x] [Review][Patch] Picked exercise / "+ Série" / menu actions silently dropped while busy — actions queued [app/workouts/[id].tsx]
- [x] [Review][Patch] ⋯ menu acted on a stale snapshot of the exercise — resolved by id from the live tree [app/workouts/[id].tsx]
- [x] [Review][Patch] Duplicate name: generic message and unreachable "Utiliser" (archived / stale catalog) — « X » existe déjà. + Utiliser on the found exercise [ExercisePickerSheet.tsx]
- [x] [Review][Patch] New exercises had no rest (epic: default 90 s) — 90 s strength/bodyweight, 60 s hold, none for cardio [ExercisePickerSheet.tsx]
- [x] [Review][Patch] "RÉCENTS" counted the current and future planned sessions; index-based list keys [training-repo.ts, ExercisePickerSheet.tsx]
- [x] [Review][Patch] Header missing "séries" (AC1) [ExerciseRow.tsx]
- [x] [Review][Patch] Accessibility: radios `checked`, inline errors announced, 48 dp targets, effort chips on accent/accentForeground; keep-awake tag per session; Android keyboard `height` like the other screens; stopwatch never negative; finish sheet reset on close [several]
- [x] [Review][Patch] `parseDecimal` refused "82," / ",5" [training-format.ts]
- [x] [Review][Defer] iOS `keyboardVerticalOffset` under the native header — deferred
- [x] [Review][Defer] White ✓ on catSport contrast in dark mode (same as the habit row) — deferred
- [x] [Review][Defer] Rest beep while a voice memo records switches the global audio mode — deferred
- [x] [Review][Defer] Every write invalidates all training queries; whole screen re-renders each second — deferred (perf)
- [x] [Review][Defer] Finished / planned sessions opened here are fully editable, no start for a planned one — deferred to 12.6 (detail/edit)
- [x] [Review][Defer] Same exercise addable twice; addExercise + first set not atomic — deferred
- [x] [Review][Defer] "préc." mapped by rank across duplicate entries of the previous session — deferred
- [x] [Review][Defer] Session stopwatch in the meta line, not the nav header (setOptions every second) — deferred
- [x] [Review][Defer] Tap the name → Exercise Progression — Story 12.6
- [x] [Review][Defer] Clearing a metric on a checked set shows "Indique … d'abord." — deferred
- Dismissed: Android silent mode (expo-audio doc: `playsInSilentMode:false` suppresses on silent/vibrate), decimal comma (French-only app, PRD §6.1), pre-filled vs placeholder (DL-UX-15), swipe-to-dismiss (app-wide, already deferred), no committed helper script (no mobile test runner), `Math.abs` for WEIGHT_REPS (repo rejects negative loads there), unknown tracking type branch, duration-parse quirks ("090"), keep-awake async race, finish-sheet duration vs endedAt, removed mount-time audio mode (no other player in the app).

## Dev Notes

- Expo v56 docs read (apps/mobile/AGENTS.md): `useKeepAwake(tag?)` — no rebuild; `expo-audio` `useAudioPlayer(require(...))`, `player.seekTo(0)` + `play()`, audio mode is **global**, `playsInSilentMode: false` respects the iOS mute switch and Android silent/vibrate.
- UX sources: EXPERIENCE.md (Exercise row, Set row, "+ Série", Duration field, Rest timer, Session stopwatch, Exercise picker, Finish sheet, microcopy) + DL-UX-15/16.
- Interaction rules: no swipe, no long-press; destructive actions behind visible buttons + confirm.
- Keyboards: reps/durations `number-pad`, kg/km `decimal-pad` (comma accepted); the ± toggle exists because iOS decimal-pad has no minus.
- 12.4 intelligence: `useWorkoutTree`, `TRAINING_KEY` invalidation, synchronous ref locks for async taps, `isInProgress/isFinished`, `formatWorkoutSet`.

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (claude-opus-5-5)

### Completion Notes List

- Expo v56 docs read for `expo-keep-awake` and `expo-audio` (AGENTS.md). `expo-keep-awake` was only a transitive dependency (unresolvable under pnpm) — declared via `npx expo install expo-keep-awake` (~56.0.3, the version already in the native build: no rebuild per the docs; lockfile +3 lines). Used via `activateKeepAwakeAsync/deactivateKeepAwake` in an effect because it must only apply to unfinished sessions (a hook can't be conditional).
- Rest sound: generated `assets/sounds/rest-end.wav` (two soft tones, 0.4 s); `lib/rest-sound.ts` re-asserts `playsInSilentMode: false` + `duckOthers` right before each play (audio mode is global), never throws. `VoiceRecorder` now sets its recording mode when a recording starts instead of on mount (it was forcing playback through silent mode app-wide).
- Screen `app/workouts/[id].tsx`: renamable name, live stopwatch, Terminer (header) → finish sheet; collapsible multi-open exercise rows (first unfinished open on entry), previous performance per exercise (`useQueries`), "+ Série" copying the last set, picker (recent then A→Z, create with tracking type, duplicate → Utiliser), ⋯ menu (rest presets saved on the exercise, remove last set, remove exercise confirmed), rest bar from an end timestamp with +15 s / Passer and "Repos terminé." for 3 s (sound only in the foreground).
- `SetRow`: per-type fields, ± load toggle for bodyweight, hold stopwatch for durations, "préc." reference, commit on blur, check commits pending edits first, synchronous lock, inline microcopy errors.
- Repo additions: `updateWorkoutInfo`, `setExerciseRest`, `listRecentExerciseIds`. Pure parsing helpers (`parseDurationInput`: digits-only keypad "130" → 1:30, etc.) verified by script (45 cases with 12.4's).
- The progression button is hidden until Story 12.6 adds the `/exercises/[id]` route.
- Validation: mobile typecheck, lint 0 errors, Android bundle OK (1988 modules; sound asset in `raw/`). Not run on a device — keep-awake, the beep in silent/normal mode, keyboards and the rest timer need Mel's on-device check.

### File List

- apps/mobile/app/workouts/[id].tsx (rewritten — Active Session)
- apps/mobile/src/components/workouts/SetRow.tsx (new)
- apps/mobile/src/components/workouts/ExerciseRow.tsx (new)
- apps/mobile/src/components/workouts/ExerciseMenuSheet.tsx (new)
- apps/mobile/src/components/workouts/ExercisePickerSheet.tsx (new)
- apps/mobile/src/components/workouts/FinishWorkoutSheet.tsx (new)
- apps/mobile/src/components/workouts/RestTimerBar.tsx (new)
- apps/mobile/src/components/workouts/useSessionClock.ts (new)
- apps/mobile/src/components/workouts/trainingErrors.ts (new)
- apps/mobile/src/lib/rest-sound.ts (new)
- apps/mobile/src/lib/training-format.ts (modified)
- apps/mobile/src/offline/training-repo.ts (modified)
- apps/mobile/src/components/capture/VoiceRecorder.tsx (modified)
- apps/mobile/assets/sounds/rest-end.wav (new)
- apps/mobile/package.json, pnpm-lock.yaml (modified — expo-keep-awake declared)
- _bmad-output/implementation-artifacts/sprint-status.yaml (modified)

## Change Log

- 2026-09-23 — Story 12.5 implemented: Active Session screen (collapsible exercises, set entry per tracking type, rest timer with silent-respecting sound, stopwatches, picker, finish sheet), keep-awake, VoiceRecorder audio-mode fix. Status → review.
- 2026-09-23 — Code review: 17 patches applied (rest timer, iOS beep, pending-edit flush, rounding rewrites, picker duplicates, a11y), 10 deferred. Status → done.
