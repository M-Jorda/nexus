# Story 32.1: The exercise screen, redone

Status: review

Requirements: `../planning-artifacts/epics/epic-32-exercise-event-reminders.md` — "Story 32.1".
32.2 (add-event screen) and 32.3 (reminders) are NOT part of this story.

## Tasks

- [x] Pure rules in `packages/types/src/exercise-settings.ts`: `ExerciseSettings` (equipment, load unit, default sets/reps, favourite), `normalizeExerciseSettings`, `patchExerciseSettings`, `loadInUnit` / `loadToKg`, `defaultSetsFor`, `duplicateName`, `exerciseRecords`; `Exercise.settings` in `entities.ts`.
- [x] Data and sync (one nullable JSON column): Prisma `Exercise.settings` + migration `20261209160000_exercise_settings` (written, NOT applied), API sync payload schema, `applyExercise`, `toApiExercise`; phone `exercises.settings_json` (schema v39 + migration), model, hydration, sync plan, `toApiExercise`.
- [x] Phone repo (`training-repo.ts`): `setExerciseSettings`, `defaultSetsOf`, `duplicateExercise`, `listOpenWorkouts`, `addExerciseWithDefaults`, `swapExerciseInOpenSessions`.
- [x] UI: `ExerciseSettingsCard` (a), `ExerciseRecordsCard` + last five sessions with "Tout l'historique" (b), `ExerciseActionsCard` — add to a session, swap for a variant, duplicate (c); the screen `app/exercises/[id].tsx` reordered (settings, curves, records, actions, then the coach / photo / demonstration / muscles cards it already had, then the sessions).
- [x] Default sets used when an exercise is added from the session screen (`app/workouts/[id].tsx`), only when there is no last time.
- [x] i18n fr / en / es (`sport.exerciseSheet`).
- [x] Tests: `apps/api/src/lib/exercise-settings.test.ts` (10).
- [x] README (Santé line) extended.

## Dev Agent Record

### Review fixes (round 2)

- Duplicate name shortened inside `duplicateName` (<= 100). One repo rule `addExerciseWithDefaults` (previous first set, else defaults, else one empty set) used by the session screen and the exercise sheet. Swap empties the old pre-filled sets and skips an entry whose session+section already holds the variant. Bodyweight records have no `volume` (reps only). Swap picker is restricted to same type, not itself, no creation. `listOpenWorkouts`: date >= yesterday or in progress. Settings counts also save on blur and on leaving the screen.

### Decisions

- **Synced model changed (flag for `sync-guard`)**: one new nullable `Exercise.settings` JSON column rather than four columns; it follows the `coachNotes` pattern end to end. Absent from an older server or app = keep what the other side has. The migration file is written; the real database is not migrated (deploy waits for the end of epic 31, see memory).
- **Rest between sets and archived** reuse the existing `restSeconds` / `archivedAt` (same `RestChoice` chips as the session menu, same `updateExercise`), not new settings.
- **Load unit** is a per-exercise override ("Comme l'app" by default, or kg / lb). It is applied on the exercise sheet (records). The curve (`ProgressChart`), the session rows and the rest of the app keep the global Réglages unit: weights stay in kg everywhere.
- **Default sets / reps** are offered only for rep-counted types (load and reps, bodyweight); only used when adding the exercise to a session and nothing was done last time (last time's first set still wins). Reps alone make one set.
- **Records** (`exerciseRecords`): per type — estimated 1RM, heaviest load, most reps, best session volume (load and reps); most reps and volume (bodyweight); longest hold; longest distance and best pace. Completed sets only, warm-up / skill / stretch sections out (the screen passes `data.sessions`), sets with a variant (tempo…) out, earliest day kept on a tie.
- **Swap for a variant**: the variant must have the same tracking type (else refused with a sentence); it replaces the exercise only in sessions not finished (no end time) and only in entries with no completed set. Returns how many.
- **Duplicate**: copies type, rest, muscles and settings under "Name (copie)" / "(copie 2)"; not the coach's words, notes or photo. Opens the copy.
- **Add to a session**: lists unfinished sessions, or a new one today; arrives with the default sets.
- **Own photo (30.4)** no longer a separate card: `ExerciseOwnPhoto` sits in the demonstration card (`ExerciseDemo`), in the catalogue photo's slot and size, when the catalogue has no photo for the exercise. With a catalogue photo, the catalogue stays; the own photo is behind a discreet "MA PHOTO" link under it. Exercise photos are shown nowhere else (session rows and pickers show none).
- **Load unit per exercise** now applies to the curve (axis, record), the history lines on the exercise screen, and the session screen rows (`ExerciseRow`, and the running screen: `RunningSet` / `useSetDraft` display and typing, `ExercisePanel` column title, `SupersetPanel` last-time line, and `running/summaries.ts` pills, last-time line and plan summary, each taking the unit from `entry.exercise.settings`; `ExerciseRow`: column title, typed values both ways, last time, folded summary, set-plan panel). `withLoadUnit` (lib/units.ts) lends the exercise's unit for one synchronous call; the rule `resolveLoadUnit` and the kg/lb conversions are in `@nexus/types`. Storage stays kg.
- **Review fixes**: the own photo is reachable offline on a matched exercise ("MA PHOTO" link next to "Afficher la démonstration"), and a matched entry with no image shows the own photo in its place; the recap lines (`recap-format.ts`, `RecapLines.tsx`) and the planned-session sheet follow the exercise's unit; a typed load is re-expressed in the new unit if the unit changes while the draft is unsaved (`useSetDraft`); the post-session coach always states the equipment rule, lists the excluded exercises, and drops a `swap` that names one.
- **Favourite and equipment are for the coach** (`@nexus/types` `coach-exercise-prefs.ts`): `equipmentCompatible` (an exercise needing barbell/dumbbell/machine/cable/band/kettlebell is refused only when Mel declared a non-empty equipment list in his training profile and lacks the matching item; bodyweight, other and unset are always kept), `coachCandidates` (compatible, favourites first) and `preferProposals` (drops known incompatible proposals, favourites first). Used by the warm-up/skill/stretch proposals (`session-proposals.ts`: prompt lists favourites and excluded exercises, result filtered and ordered) and by the post-session swap suggestion (`coach-ai.ts`: prefer favourites, never absent equipment). The coach runs on the phone (aiJson), where `settings` already are.

### Not done / uncertain

- No integration test for the sync of `settings` (`sync-training.test.ts` needs the test database migrated); the payload schema is `.strict()`, so an older server would reject a newer phone's `settings` until it is deployed.
- No device run; the mobile app has no automated tests.

### Checks

`pnpm typecheck` passes; `exercise-settings` (10) and `xp-equipment` (37) pass; `pnpm lint`: only the two pre-existing findings (energy-service.ts, note-sort.ts); `check-ui-rules.mjs` passes; mobile Prettier clean on touched files. `@nexus/types` `dist` rebuilt and Prisma client regenerated (no DB touched).

### Open points

Resolved (Mel's decisions): favourite and equipment feed the coach (see above); the own photo takes the catalogue photo's place when there is none; the per-exercise unit applies to the curve and the session rows.
