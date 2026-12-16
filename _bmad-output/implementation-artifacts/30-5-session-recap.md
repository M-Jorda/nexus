# Story 30.5: The session recap

Status: review

Requirements: `../planning-artifacts/epics/epic-30-session-screen-sections-objectives.md`, "Story 30.5" — all its
bullets are acceptance criteria. Mockup: `../planning-artifacts/ux-designs/ux-NEXUS-2026-12-08-recap/chosen.html`
(layout reference; its numbers are examples). Mobile + `@nexus/types` only: no schema or sync change.

## Design decisions (do not reopen)

### Comparison rules (pure, `packages/types/src/session-recap.ts`, Vitest tests on the API side)

- **Compared with**: the latest *finished* session with the same name that comes before this one (date, then
  creation). None → no verdict, no arrows, no "Voir l'évolution", no deltas on the tiles.
- **An exercise's value**: its best done set, exactly as records and curves compute it (`progressMarks` /
  `buildProgress`: estimated 1RM, reps, hold, pace). Same variant only, `movementChangedOn` respected, pace is better
  lower. Check how assisted exercises (`getAssist`) are stored: never show ▲ for what is only more assistance.
- Compare with the same exercise in the compared session. Exercise absent from it, or nothing done → no arrow.
- `=` when the change rounds to 0 %; otherwise ▲ / ▼. A superset line shows the mean of its members' changes.
- **Verdict**: the rule of `chainedProgress` — mean of the exercise changes, each capped at ±`STEP_CAP_PERCENT`,
  only for entries that count in progress (`entryCountsInProgress`). "Mieux que le {date} ▲ n %" /
  "Moins bien que le {date} ▼ n %" / "Comme le {date}". No comparable exercise → no verdict.
- **Tiles**: duration (whole session, delta in minutes); volume = Σ reps × load of done sets (the user's unit, tonnes
  from 1000 kg; hidden when both sessions have none); done sets; calories (`localSessionKcal` of each session). Volume
  and sets leave out warm-up and stretches. The calories tile's second line is the delta, then "FC n" when there is a
  heart rate. A value that cannot be computed hides its delta (or its tile).

### Screen

- New components under `src/components/workouts/recap/`; `app/workouts/[id].tsx` is already 1600 lines. The recap
  replaces the read-only detail (`readOnly`); "Modifier" still switches to today's editor, "OK" comes back.
- Finishing: no `router.back()` and no records alert — the same screen becomes the recap. Flush, pause, rest clear,
  coach review and `openWatchApp()` as today. Heart rate and watch session are read again when the app comes back to
  the foreground (Mi Fitness publishes them only once opened).
- Bottom button "Fermer" (goes back), fixed under the scrolling content.
- "Voir l'évolution" is a view of the same screen (not a route); "Revenir" and Android back return to the recap.
  One pair of bars per compared exercise or superset: grey last time, orange today, change in percent, 🏆 on a record.
- Records: the existing `RecordsCard`.
- Muscles worked (warm-up and stretches left out) beside the coach's review, shortened with "Lire la suite", which
  unfolds the whole of what `CoachReviewCard` shows today. No review → the muscles alone, no placeholder.
- One line per exercise or superset, summary "4 × 8 · 5 kg" when the sets are alike (else the best set). Touching it
  unfolds: its sets (as today), the note, the muscles, the link to the progression screen, and for a superset
  "save the superset". An exercise with nothing done says so.
- Warm-up and stretches: one line each ("Échauffement · 4 exos ✓"), unfolding to the same detail, no arrow. Skill
  work keeps its own lines; its arrow follows the best hold and stays out of the verdict. Other section headings as
  today.
- Effort / soreness / note: one row, "Ajouter" or "Modifier" opens `FinishWorkoutSheet` in edit mode.
- **Kept, below the above**: full heart-rate readings line, watch session line, delete. The session name, date and
  times are at the top.
- Dark and light theme through `useTheme`; UI through `L()` in fr / en / es; accessibility labels on arrows and bars.

## Constraints

No command against the real database, no commit, `TextField` / `KeyboardModal` rules, mobile Prettier, README
updated, `pnpm typecheck`, `pnpm lint`, targeted tests. Expo SDK 56 docs apply (`apps/mobile/AGENTS.md`).

## Dev Agent Record

### Completion Notes

- Comparison rules in `packages/types/src/session-recap.ts` (20 Vitest tests). The best set is injected: the phone
  passes `buildProgress`, so records, curves and recap pick the same one. `movementChangedOn` moved there from
  `exercise-insights.ts`.
- The recap replaces the read-only detail; "Terminer" stays on the screen (no records alert, no `router.back()`);
  heart rate, watch session, calories and comparison are read again when the app returns to the foreground.
- The AI review is not asked twice although the screen now stays mounted: `reviewWorkout` already ignores a second
  concurrent call for the same session.

Choices not covered by the story:

- A same-name session with no done set is passed over for the comparison.
- Assistance (negative load): when today's best set has more assistance than last time's and the change is not a
  step back, there is no arrow at all (not even `=`).
- Volume counts positive loads only, and no skill work (its `reps` are attempts). Skill sets count in "séries".
- In pounds the volume stays in lb (no tonnes).
- The same exercise twice in a session is compared once, all its sets together (skill and training apart).
- `movementChangedOn`: both sessions must be on or after the change.
- "Ajouter" while the effort or the soreness is missing, "Modifier" once both are noted.
- "Voir l'évolution" is hidden when no exercise at all compares; it shows without a verdict when only skill compares.
- Evolution bars: the longer one is full width, the other in proportion to the change. A superset is named by its
  members.
- The session name stays in the native header; date and times are the first line under it.

### File List

- `packages/types/src/session-recap.ts` (new), `packages/types/src/index.ts`
- `apps/api/src/lib/session-recap.test.ts` (new)
- `apps/mobile/src/components/workouts/recap/` (new): `SessionRecap.tsx`, `RecapTiles.tsx`, `RecapCoach.tsx`,
  `RecapLines.tsx`, `RecapEvolution.tsx`, `Verdict.tsx`, `TrendMark.tsx`, `recap-format.ts`, `useSessionRecap.ts`
- `apps/mobile/app/workouts/[id].tsx`
- `apps/mobile/src/offline/training-repo.ts` (`workoutsNamed`)
- `apps/mobile/src/lib/exercise-insights.ts`, `apps/mobile/src/training/coach-ai.ts` (`movementChangedOn` import)
- `apps/mobile/src/i18n/{fr,en,es}/sport.ts`
- `README.md`

### Checks

- `vitest run` on session-recap, session-sections and training-insights: 47 / 47 pass.
- `pnpm typecheck`: pass.
- `pnpm lint`: one error and one warning, both in files this story does not touch
  (`apps/api/src/services/energy-service.ts` unused `DAY_MS`; `packages/types/src/note-sort.ts`). The mobile UI
  rules script, run on its own, passes.

### Not verified

- Nothing was run on a phone or emulator (no Android build): layout at 390 px, dark and light themes, the header in
  "Évolution", Android back, TalkBack labels, and the re-read after the watch app are unchecked.
- The mobile code has no automated tests (summary texts, tiles).
