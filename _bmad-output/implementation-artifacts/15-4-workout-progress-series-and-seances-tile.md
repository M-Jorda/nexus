---
baseline_commit: 9a7a81cdf42412312d0cd77d143c14be55eb97a2
---

# Story 15.4: Workout-progress series and Séances tile

Status: done

## Story

As Mel,
I want to see how each of my routines (Push, Pull, Jambes…) progresses session after session — in volume, strength or % since the first time — on Accueil and in Sport,
so that I see the effect of my training at a glance (DL-V2-6 item 4, DL-V2-10/16/17).

## Acceptance Criteria

1. **Pure series** `src/lib/session-progress.ts`, computed client-side from the local workout trees (offline, no API change). A **routine** = sessions with the same name (trimmed, case-insensitive). A session counts when it is finished (`!isInProgress`) and has ≥ 1 completed set. Per session:
   - **Vol** = Σ `weightKg × reps` over completed sets of `WEIGHT_REPS` exercises with weight > 0 and reps ≥ 1 (kg).
   - **Force** = mean over the session's `WEIGHT_REPS` exercises of each exercise's best estimated 1RM (same Epley as the progression screen, reps capped at 12, a single = its weight) (kg).
   - **%** = `(Vol − Vol of the routine's first session) / Vol of the first session × 100` (0 for the first session; routines whose first volume is 0 are skipped for %).
   Sessions with no value for the measure are left out of that series.
2. **Which routines:** at most **5**, the ones with the most recent session first; each routine keeps its last **8** sessions (oldest → newest). Colors in series order `series1…series5` (DL-V2-27), legend with routine names.
3. **Measure pill "Vol · Force · %"** (DESIGN.md → Measure pill): small segmented text on `surfaceRaised`, active option bold `accentText`. Tapping an option changes the measure **without leaving Accueil** (tile tap = Sport). Default **Vol**; the choice is **remembered between launches** (WatermelonDB `localStorage`, like Apparence) and shared by the Sport card.
4. **Séances tile** (half width, from 15.3): header "Séances" + pill; headline = change of the **latest session vs the previous session of the same routine** in the chosen measure, "↗ 11 %" / "↘ 4 %" / "= 0 %" in `accentText` (for "%" the headline is the latest session's % since first); the chart (lines only, no axes, stroke 2.2, height ~56); legend "● Push ● Pull ● Jambes" (dots in series colors, names `inkSecondary`, truncated). Keeps 15.3's behaviours: running session caption + resume, error state, "Aucune séance. Commence ta première." when there is no session at all; when sessions exist but none has a value for the measure → "Pas encore de données pour cette mesure."
5. **Sport → Séances card "Volume par séance"** (title follows the measure: "Volume par séance" / "Force moyenne par séance" / "Progression depuis la 1re séance"), full-width card above the session list with the same pill, a larger chart (height ~140, light horizontal guides allowed) and the legend; nothing when there is no finished session.
6. **Accessibility:** pill options are radio buttons with the measure name spoken ("Volume", "Force", "Pourcentage"); the chart is hidden from TalkBack, the tile's spoken summary includes the headline ("Séances, volume en hausse de 11 % sur Push"); pill options get a 48 dp hit area.
7. `tsc` clean; Prettier only on new files; bundle OK; JS only. The pure lib is exercised with Node type-stripping on real-looking fixtures (two routines, a first session with 0 volume, an in-progress session, uncompleted sets).

## Tasks / Subtasks

- [x] T1 — `src/lib/progression.ts`: export `estimatedOneRepMax(reps, weightKg)` (the Epley already inside `score`) and use it there (no behaviour change).
- [x] T2 — `src/lib/session-progress.ts` + fixture run (AC 1, 2, 7).
- [x] T3 — `src/store/session-measure.store.ts` (Zustand + localStorage key `ui.sessionMeasure`, hydrate once) and `src/components/sport/MeasurePill.tsx` (AC 3, 6).
- [x] T4 — `src/components/sport/SessionChart.tsx` (multi-line SVG, series colors, optional guides) + `SessionLegend` (AC 2, 4, 5).
- [x] T5 — `SeancesTile` upgrade (AC 4, 6); `WorkoutsSegment`: "Volume par séance" card on top (AC 5).
- [x] T6 — Verify (AC 7).

## Dev Notes

- Sources: DESIGN.md (Séances tile, Session chart, Measure pill, series colors), EXPERIENCE.md (Measure pill behaviour, "remembered between launches", Implementation notes: at most five routines, storage per device), DL-V2-10/16/17/22/27.
- Data: `useWorkoutsList()` (local trees `WorkoutLog → exercises[] → { exercise: { trackingType }, sets[] }`), `isInProgress` (`src/lib/training-format.ts`).
- Pill inside a pressable Tile: the pill's own `Pressable`s capture their taps, so the tile's `onPress` does not fire (RN responder) — verify.
- Guardrails: colors via `useTheme()`; no new dependency (`react-native-svg`); French; Prettier only on new files.

## Code Review (1 read-only reviewer: bugs + edge cases + AC — 2026-09-24)

AC verdict before fixes: AC 1–3, 5 pass; AC 4 partial; AC 6 fail (TalkBack); AC 7 verified by the dev log.

**Fixed:**
- [x] **HIGH — TalkBack could not change the measure on Accueil** (the tile is one button; the pill is hidden with its content) → `Tile` supports `accessibilityActions`; the Séances tile exposes "Changer de mesure" (Vol → Force → %).
- [x] Pill options under 48 dp → vertical hit slop 16, `minWidth` 28 + horizontal padding.
- [x] A brand-new routine's first session hid real changes elsewhere ("= 0 % Jambes") → the headline uses the most recently trained routine with ≥ 2 sessions; alone, a new routine reads "1re séance" (fixture: Push +10 % kept while Jambes is new).
- [x] Spoken "en hausse de 0 %" → "stable"; the % measure reads "Push à +12 % depuis la première séance" (a level, not a change) and displays "+12 %".
- [x] Same-day tie → `SessionPoint.createdAt` tie-break.
- [x] Hydrate race could overwrite a measure chosen while loading → skipped once hydrated.
- [x] O(n²) grouping → push; series memoized in the tile and the card.
- [x] AC 1 deviation (% base = first session with a volume) documented in the Completion Notes.

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (claude-opus-5-5) — bmad-dev-story, 2026-09-24

### Debug Log References

- `session-progress.ts` run with Node type-stripping on fixtures: Push 08/09 volume 1 180 kg (60×10 + 60×8 + 100×1, the unchecked 60×8 excluded); force 90 kg (mean of Epley 80 and a single 100); "Push" / "push " grouped; in-progress session ignored; Pull (latest) listed first; headline Pull +10 %; % series Pull [0, 10], Push [0, 8].
- `tsc` exit 0; Android bundle 3907 modules. JS only.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- `progression.ts` now exports `estimatedOneRepMax` (the Epley that was inline in `score`) — no behaviour change, shared with the series.
- `session-progress.ts`: `sessionVolume`, `sessionForce`, `routineSeries(workouts, measure)` (≤ 5 routines, most recent first; ≤ 8 sessions each), `headline` (latest session vs the previous one of its routine), `percentHeadline`.
- **Deviation from AC 1 (%):** the % base is the routine's **first session with a volume** (not the very first session), and sessions without volume are left out — otherwise a routine whose first session was bodyweight-only would never get a %, and that session showed a meaningless −100 % (caught by the fixture run).
- `session-measure.store.ts` (Zustand + WatermelonDB localStorage `ui.sessionMeasure`, default Vol); `MeasurePill` (radio semantics, 48 dp hit area via hitSlop, its taps don't reach the tile); `SessionChart` (right-aligned multi-line SVG, series 1–5, optional guides, single point → dot) + `SessionLegend`.
- Séances tile: pill in the header, headline "↗ 11 %" + routine, chart, legend (or "En cours : …" with resume), "Pas encore de données pour cette mesure." when no value; week count kept in the spoken summary. Sport → Séances: `SessionProgressCard` above the list, title per measure.
- **Not verified by me:** on device (Mel).

### File List

- apps/mobile/src/components/accueil/SeancesTile.tsx
- (new) apps/mobile/src/components/sport/MeasurePill.tsx
- (new) apps/mobile/src/components/sport/SessionChart.tsx
- (new) apps/mobile/src/components/sport/SessionProgressCard.tsx
- apps/mobile/src/components/workouts/WorkoutsSegment.tsx
- apps/mobile/src/lib/progression.ts
- (new) apps/mobile/src/lib/session-progress.ts
- (new) apps/mobile/src/store/session-measure.store.ts
- _bmad-output/implementation-artifacts/15-4-workout-progress-series-and-seances-tile.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

## Change Log

- 2026-09-24 — Story 15.4 implemented: per-routine session progress (Vol · Force · %), Séances tile chart + pill, Sport card.
- 2026-09-24 — Code review: 8 findings fixed (TalkBack measure action, pill targets, headline for new routines, spoken wording, tie-break, hydrate race, perf). Status → done.
