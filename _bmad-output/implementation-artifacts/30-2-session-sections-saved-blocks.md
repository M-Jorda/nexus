# Story 30.2: Session sections and saved blocks

Status: review

Requirements: `../planning-artifacts/epics/epic-30-session-screen-sections-objectives.md`, "Story 30.2" — all its
bullets are acceptance criteria, except "estimated duration per section" (later).
Builds on 30.1 (`apps/mobile/src/components/workouts/running/`, `packages/types/src/running-session.ts`).

## Design decisions (do not reopen)

- **Data**: `WorkoutExercise.section String?` (null = main "Séance", so old sessions do not change) and
  `WorkoutSet.holdSec Int?` (a skill's best hold). Skill attempts are stored in `reps`, practice time in `durationSec`.
- **Section list**: built-in ids `warmup, skill, main, finisher, stretch` with their default order, defined in
  `@nexus/types`. Renames, additions and order live in `personalInfo.sessionSections: {id, name}[]` (optional, same
  path as `savedSupersets`). Built-ins cannot be removed; a custom one is added before `stretch`. Custom sections
  behave like `main`.
- **Order**: entries are shown grouped by section rank, then `position`. A pure function in `@nexus/types`, used by
  the running screen, the not-started / edit list and the read-only detail. A superset moves between sections whole.
- **Assigning**: a "Section" choice in `ExerciseMenuSheet`; adding from a section of the session plan puts the
  exercise there. Section management (rename, add) is reached from the session plan.
- **Skipping a section**: from its header in the session plan; kept on the phone per session
  (`src/lib/training-prefs.ts`), not synced. Skipped blocks are not "left to do" for auto-advance; touching one
  un-skips it.
- **Progress bar and plan**: grouped by section (a wider gap between groups; section name in the progress label and
  as headings in the plan). With only `main`, the screen looks as it does after 30.1.
- **Saved blocks**: `personalInfo.savedBlocks: {id, name, section, exercises[]}` (max 50), same exercise shape as
  `SavedSuperset` plus `linked` (in the superset of the one above). Saved from a section header in the plan, added in
  one touch from the same place. Same name replaces.
- **List mode** (`warmup`, `stretch`): the running screen's middle shows the whole section as one list — a row per
  exercise with one check (it checks all its sets), and for items with a duration a timer; "Enchaîner" runs the
  timers one after the other, checking each (reuse `set-clock.store` and the rest-sound beeps). No load or reps
  shown, no rest started. A set checked in these sections needs no value (relax the check in `training-repo.ts` and
  wherever the API refuses it).
- **Skill mode**: practice time is the only required value to check a set; best hold and attempts optional, whatever
  the exercise's tracking type (these fields must not be sanitised away).
- **Records and progression**: `warmup`, `stretch` and `skill` entries are excluded by section from records,
  progression, volume and "sets per muscle" — on the phone and in the API. `countsInProgress` (by name) stays as the
  fallback for entries with a null section. A skill's best hold (`holdSec`) has its own curve on the exercise screen.
- **Last time**: `recentPerformances` only compares like with like (skill with skill, list with list, the rest with
  the rest).

## Tasks

1. [x] Prisma schema + migration SQL; sync payload schemas (new fields optional so an older app keeps them), sync
   service, workout routes / services (including copy / "redo" of a session); user schema for the two profile lists.
2. [x] Mobile offline schema v33 + migration, models, hydration, sync plan, repo.
3. [x] `@nexus/types`: types and pure section rules, with Vitest tests in `apps/api/src/lib/`.
4. [x] UI (French, English, Spanish through `L()`), records / progression filters.
5. [x] README (user-facing, French).

## Constraints

- **Never run `prisma migrate dev`, `migrate deploy`, `db push` or `migrate reset` against the real database.**
  Write the migration folder by hand or with `prisma migrate diff --script` between schema files; run
  `prisma generate`. Integration tests may migrate the `<db>_test` database only.
- Do not commit. Do not touch `_bmad-output/planning-artifacts/epics.md` (its deletion is intentional), the PDFs,
  `CLAUDE.md` or `.claude/`.
- `@nexus/types` is consumed from `dist`: `pnpm --filter @nexus/types build` before testing.
- Done when typecheck passes for all packages, lint adds no new error (one pre-existing in `energy-service.ts`), and
  the targeted tests pass.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`).

### Completion Notes

- Migration `20261208120000_session_sections` written without touching the real database. The API must be updated
  and the migration applied before the new app syncs: the old strict schemas refuse `section` / `holdSec`.
- With an older server, `sessionSections` and `savedBlocks` are silently dropped (200) and then overwritten
  locally: the API must be updated before the app.
- The main section is stored as null. The by-name `countsInProgress` fallback applies only where it already did.
- A saved block replaces the same name within its section only. Custom sections cannot be removed (not asked).
- Moving an exercise out of warm-up / stretches unchecks its checked sets that have no value.
- Supersets are joined within one section only; the reorder sheet sorts a dragged row back into its section.
- Repeating a session keeps one entry per exercise and section. The AI plan adjustment never removes warm-up, skill
  or stretch entries; the coach review ignores them.
- Weekly set counts (workouts segment, body composition card) exclude the three sections. Calories, day facts, the
  program segment and the API health context are unchanged.
- Not tried on a device (no Android build); mobile checked by typecheck and lint. `sync-guard` not run.

### File List

- `packages/types/src/`: `session-sections.ts` (new), `running-session.ts`, `entities.ts`, `api.ts`, `index.ts`
- `apps/api/`: `prisma/schema.prisma`, the migration, `schemas/`, `lib/workout-set-rules.ts`,
  `services/{training-sync,workout-service,exercise-service,user-service}.ts` and tests
- `apps/mobile/`: `offline/`, `components/workouts/` (`SectionSheet.tsx`, `running/SectionList.tsx` new),
  `hooks/useSessionSections.ts` (new), `lib/`, `store/set-clock.store.ts`, `training/`, `i18n/`,
  `app/workouts/[id].tsx`, `app/exercises/[id].tsx`
- `README.md`
