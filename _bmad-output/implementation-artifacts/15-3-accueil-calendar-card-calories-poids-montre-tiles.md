---
baseline_commit: 93dc8a946dc284dc3e5c30a4c558f971eb9674ea
---

# Story 15.3: Accueil — calendar card, Calories, Poids, Montre tiles

Status: done

## Story

As Mel,
I want Accueil to show my day at a glance — today's event and the week, calories and macros left, my weight trend, my workouts and my watch data — in soft dark tiles,
so that I know where I stand without searching (DL-V2-6, J3 "sans chercher").

**Scope:** replace the body of `app/(tabs)/index.tsx` (the old dashboard) with the v2 Accueil layout. The **Séances tile** is a simple version here (count + resume); its progression chart and "Vol · Force · %" pill are Story 15.4. Mobile only.

## Acceptance Criteria

1. **Layout (fixed order, DL-V2-6/16/20):** `SpaceHeader` (date line + "Aujourd'hui" + sync dot, from 15.2) → calendar card (full width) → Calories tile (full width) → Poids tile + Séances tile (two columns) → Montre tile (full width). Single vertical `ScrollView`, 16 px side margin, 9 px between blocks, 8 px between tiles, pull-to-refresh refetches every source. Removed from Accueil (DL-V2-6, PRD FR-21 amended): habit metrics, streaks, recent notes, graph preview, people card, the old `TrainingCard`.
2. **Tile look (DESIGN.md → Tile, Elevation):** radius 20, 1 px `borderHairline`, soft diagonal gradient `surfaceOverlay → surfaceRaised` (160°) — use `react-native-svg` `LinearGradient` behind the content (no new dependency) — padding 10–12; header row = label (12, `inkSecondary`) left + a context element right; headline figure 20/800 `inkPrimary`, units smaller and muted ("70,0 <small>kg</small>"). French number formatting everywhere ("1 070", "70,0", "−1,5", "7 h 12").
3. **Calendar card:** `surfaceRaised` card radius 16, hairline. **Week strip** Monday→Sunday of the current week: 7 chips (weekday letter over date number, ≥ 40 dp wide / 48 dp tap area); today filled `accent` with `accentForeground` text; a 4 px `accent` dot under days with events. Below: today's first upcoming event as "● 18:30 Séance Push" (time bold; all-day → "Journée"), then the week's highlights in `inkSecondary` (next 2 events after today "ven. Dentiste 9:00" + "· n cette semaine"). No event today → "Aucun événement aujourd'hui." Data: `useEventsRange(monday, sunday)` (local-first). Tap anywhere → `/calendar`.
4. **Calories tile:** header "Calories" + "+ repas" (`accentText`). Body: ring (92 px, stroke 11, track `surfaceOverlay`, progress `accent`, round caps, from 12 o'clock clockwise = consumed share) with the remaining kcal in the centre (15/800) over "restantes" (`inkSecondary`); three macro gauges on the right (label + "82/173 g", 7 px bars on `surfaceRaised`, protein `series1`, carbs `series2`, fat `series3`). Numbers **identical to Santé → Nutrition**: `calorieBudget(targets.calories, totals.calories, activityKcal)` and `exerciseAdjustedTargets(...)` from `src/lib/nutrition-summary.ts`, totals from `useNutritionLog(today)`, targets `useMe().nutritionTargets`, `activityKcal` = today's `EnergyDay` from `useEnergyEstimate`. **Over goal:** ring and figure in `danger`, figure = excess, label "kcal en trop". **No targets:** ring hidden, figure = kcal eaten, caption "Définis tes objectifs" → opens Santé → Nutrition. Tap the tile → the add-meal flow (`/nutrition/ingredient-search`, meal preselected by time of day as today).
5. **Poids tile:** header "Poids" + signed delta vs 7 days ago on the estimated weight ("−1,5"): `success` when it moves **toward** `targetWeightKg` from the profile, `inkSecondary` otherwise or without a goal. Figure = today's `estimatedWeightKg` ("70,0 kg"), caption "estimé aujourd'hui" (or "pesé aujourd'hui" when `measuredWeightKg` exists today). Orange sparkline of the last 14 days of `estimatedWeightKg` (stroke 2.5, 16 % area fill, no axes). **Missing profile** (`estimate.missing` has heightCm/dateOfBirth/sex) → "Complète ton profil : il manque ta taille / ta date de naissance / ton sexe." → `/profile`. **No weigh-in** (`missing` has weighIn) → "Ajoute une pesée pour démarrer l'estimation." → `/sante?tab=poids`. Tap → `/sante?tab=poids`.
6. **Séances tile (simple, 15.4 completes it):** header "Séances"; figure = number of sessions with ≥ 1 completed set this week (local `trainingRepo.listWorkouts()`), caption "cette semaine"; if a session is **running**, caption "En cours : {name}" in `accentText` and a tap resumes it (`/workouts/{id}`); otherwise tap → `/sport?tab=seances`. No session ever → "Aucune séance. Commence ta première." → `/sport`.
7. **Montre tile:** header "Montre" + watch icon; three figures (16/700) with muted units: steps "8 432 pas", sleep "7 h 12 sommeil" (from `sleepMinutes`), "+320 kcal actives" (`activityKcal` when `activitySource === 'watch'`). Source: today's `EnergyDay` (fallback: yesterday's for sleep if today's is null). Nothing received → "Rien reçu pour le moment." Tap → `/health/activity`.
8. **Independence & states (FR-21):** each tile loads/fails on its own; loading = the tile's shape with a muted placeholder ("…"), error = "Impossible de charger …" + "Réessayer" inside the tile; no PC configured → server tiles show "Connecte ton PC pour voir …" → `/settings`, while the calendar card and Séances tile (local data) still work.
9. **Accessibility:** each tile is one button with a spoken summary (e.g. "Calories, 1 070 kilocalories restantes sur 2 520", "Poids, 70,0 kilos estimés, en baisse de 1,5", "Montre, 8 432 pas, 7 heures 12 de sommeil"); ring/gauges/sparkline hidden from TalkBack; week-strip days not separate targets (the card is one button); ≥ 48 dp targets; font scale grows tiles vertically.
10. `tsc` clean; Prettier only on new files; Android bundle builds. JS only.

## Tasks / Subtasks

- [x] T1 — Pure helpers + tests-by-inspection: `src/lib/accueil.ts` — `weekRange(todayKey)` (Mon–Sun keys), `weekStrip(todayKey, eventDates)`, `weightDelta(days, targetKg)` → `{ value, towardGoal }`, `formatSleep(minutes)` ("7 h 12"), `frNumber(n)` (narrow no-break space thousands, comma decimals, true minus). (AC 3, 5, 7)
- [x] T2 — `src/components/accueil/Tile.tsx` (gradient surface, header row, onPress, accessibilityLabel) + `Sparkline.tsx` + `Ring.tsx` (reuse NutritionSummary's ring math) + `MacroGauge.tsx`. (AC 2, 4, 5)
- [x] T3 — `CalendarCard.tsx` (AC 3).
- [x] T4 — `CaloriesTile.tsx` (AC 4), `PoidsTile.tsx` (AC 5), `SeancesTile.tsx` (AC 6), `MontreTile.tsx` (AC 7), each owning its queries and states (AC 8).
- [x] T5 — Rewrite `app/(tabs)/index.tsx`: `SpaceHeader` + ScrollView with the five blocks, pull-to-refresh (invalidate the queries used). Delete components only used by the old dashboard if nothing else imports them (`MetricCard`, `GraphPreview`, `TrainingCard` — check with grep; `TrainingCard` may still be used elsewhere). (AC 1)
- [x] T6 — Verify (AC 9, 10).

## Dev Notes

### Sources
- DESIGN.md (ux-NEXUS-2026-09-24) → Layout & Spacing (Accueil grid), Components (Calendar card, Tile and its four variants, Calorie ring, Macro gauge), Colors (series, over-goal alert), Elevation (the only gradient in the system).
- EXPERIENCE.md → Accueil order, Component Patterns (Tile as shortcut, Calorie ring, Weight delta, Missing-data prompt), State Patterns (Cold load, Load error, Missing profile, No weigh-in, Over goal, no watch data, no workouts), Accessibility Floor.
- Mock: `ux-designs/ux-NEXUS-2026-09-24/mockups/key-screens-1.html` (Accueil dark + light). Spines win on conflict.

### Data (all existing hooks — no API change)
- Nutrition: `useNutritionLog(todayDateKey())` → `log.totals`; `useMe()` → `nutritionTargets`, `personalInfo.targetWeightKg` (check the exact field path in `useUser.ts` / types); `useEnergyEstimate({ enabled })` → `EnergyEstimateResponse { missing, days: EnergyDay[] }` with `date, activityKcal, activitySource, estimatedWeightKg, measuredWeightKg, steps, sleepMinutes, partial, projected`. Today = last element whose `date === todayDateKey()` (don't assume last index if projections exist — filter `projected === false`).
- Santé → Nutrition already does the same wiring (`app/(tabs)/sante.tsx` NutritionSegment) — mirror it so the two screens always agree.
- Calendar: `useEventsRange(from, to)` in `src/hooks/useEvents.ts`; `Event { date, startTime, allDay, title }`.
- Workouts: `trainingRepo.listWorkouts()` (local) with `TRAINING_KEY`; a running session = `startedAt && !endedAt` (check how `WorkoutsSegment` detects it and reuse that logic).
- Server-dependent tiles are disabled when `useUiStore.pcBaseUrl === null`.

### Current state
- `app/(tabs)/index.tsx` after 15.2: `DashboardScreen` = `SpaceHeader` + `DashboardBody` (old content: metric cards, TrainingCard, calendar card, notes, graph preview, people). This story replaces `DashboardBody`.
- `NutritionSummary.tsx` has the ring drawing (SVG `Circle` with dash offset) — extract or mirror; don't change NutritionSummary itself (Santé restyle is 15.5).

### Guardrails
- Colors only via `useTheme()`; orange text/icons = `accentText`; one gradient only (tiles). Prettier only on new files. French, "tu". No new dependency (`react-native-svg` has `Defs`/`LinearGradient`/`Stop`).

### References
- [Source: sprint-change-proposal-2026-09-24.md#Story 15.3]
- [Source: ux-designs/ux-NEXUS-2026-09-24/DESIGN.md, EXPERIENCE.md]

## Code Review (2 read-only reviewers: bugs + edge cases combined, acceptance audit — 2026-09-24)

Acceptance audit: 8/10 AC met, AC 3 and 9 partial (fixed below). The bug hunter found one blocking defect.

**Fixed:**
- [x] **HIGH — `projected` misread.** In the energy API `projected` means "weight extrapolated since the last weigh-in" (today included), not "future day" (the estimate ends today). Filtering `!projected` dropped today on most days: Calories lost the exercise kcal (≠ Nutrition), Poids showed the last weigh-in's weight as "estimé aujourd'hui" with a stale sparkline/delta (or the "Ajoute une pesée" prompt despite a weigh-in), Montre lost today's steps/active kcal. → `pastDays` keeps every day up to today; Calories uses today's day like Nutrition.
- [x] Calories required a PC and hid meals saved offline (Nutrition shows them) → the log is read ungated; only the energy estimate (exercise part) needs the PC.
- [x] "Définis tes objectifs" flashed while the profile loaded / on error → loading and error states before the no-targets branch; neutral "…" while the log loads.
- [x] Calendar card offline showed "Aucun événement aujourd'hui" although events are mirrored locally → `useEventsRange` falls back to **all** local events in the range (offline and on network error; also benefits the Calendar screen); loading placeholder.
- [x] Finished events of today were shown as "next" → "Plus rien aujourd'hui."
- [x] 7-day delta base was off by one day after a DST change → calendar-day arithmetic (verified with TZ=Europe/Paris across 2027-03-28).
- [x] Séances: read error showed "Aucune séance…"; a session in progress was counted as done → error state; in-progress excluded.
- [x] Audit: week-strip chips < 40 dp → tighter margins; "09:00" → "9:00"; Montre figures no longer truncated (font scale); "Touche pour l'ouvrir." visible on the missing-profile prompt; over-goal spoken label "Calories, dépassement N kilocalories".

**Deferred to 15.8 (contrast pass):** light-mode green delta over the tile's gradient start (`surfaceOverlay`, 4.09:1) — check on device.
**Deferred to 15.5:** Santé → Nutrition still takes the last estimate element for exercise (same day today, but share one selector when Nutrition is restyled).

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (claude-opus-5-5) — bmad-dev-story, 2026-09-24

### Debug Log References

- `src/lib/accueil.ts` exercised with Node type-stripping: weeks Mon→Sun incl. a Sunday and a Sep/Oct straddle; "1 070", "70,0", "−1,5", "+0,4", "7 h 12"; 7-day delta −1,3 kg toward a 75 kg goal = green, away (85 kg) or no goal = neutral, single day = none.
- `npx tsc --noEmit` → exit 0; Android bundle → 3902 modules. JS only.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- **Accueil** rebuilt: `SpaceHeader` + CalendarCard → CaloriesTile → PoidsTile | SeancesTile → MontreTile; pull-to-refresh invalidates nutrition, weight/estimate, me, events and training queries.
- **Tile** (`src/components/accueil/Tile.tsx`): SVG `LinearGradient` surfaceOverlay → surfaceRaised (the only gradient), hairline, radius 20, one button with a spoken summary; inner graphics hidden from TalkBack. `Ring`, `Sparkline`, `MacroGauge`, `TileMessage` (missing-data / error line).
- **Calendar card**: week strip Mon→Sun (today accent, dot on days with events), next event today ("Journée" for all-day), next two events of the week + "n cette semaine"; local-first `useEventsRange`; opens `/calendar`.
- **Calories**: same maths as Nutrition (`calorieBudget` + `exerciseAdjustedTargets`, exercise = today's `EnergyDay.activityKcal`); over goal → danger + "kcal en trop"; no targets → kcal eaten + "Définis tes objectifs" → Nutrition; tap → add-meal flow.
- **Poids**: latest real (non-projected) estimated weight, 7-day delta green toward the Profil goal, 14-day sparkline, "pesé / estimé aujourd'hui"; missing profile → "Complète ton profil : il manque …" → `/profile`; no weigh-in → "Ajoute une pesée…" → Santé → Poids.
- **Séances** (simple; 15.4 adds the chart): sessions this week with ≥ 1 completed set (local); running session → "En cours : {name}" and tap resumes it; none ever → "Aucune séance. Commence ta première."
- **Montre**: steps, sleep (today's, else the previous day's), active kcal when the source is the watch; nothing → "Rien reçu pour le moment."; opens `/health/activity`.
- Each server tile has its own no-PC / error / loading state; calendar and Séances work offline.
- **Removed as dead code** (only the old dashboard used them): `MetricCard`, `GraphPreview`, `TrainingCard`, `useDashboard` hook and `dashboard.api` (the server endpoint stays — the web uses it). `Icon` gains `watch`.
- **Not verified by me:** the on-device look (Mel, Metro reload).

### File List

- apps/mobile/app/(tabs)/index.tsx
- (deleted) apps/mobile/src/api/dashboard.api.ts
- (new) apps/mobile/src/components/accueil/
- (deleted) apps/mobile/src/components/dashboard/GraphPreview.tsx
- (deleted) apps/mobile/src/components/dashboard/MetricCard.tsx
- apps/mobile/src/components/ui/Icon.tsx
- (deleted) apps/mobile/src/components/workouts/TrainingCard.tsx
- (deleted) apps/mobile/src/hooks/useDashboard.ts
- apps/mobile/src/hooks/useGraph.ts
- (new) apps/mobile/src/lib/accueil.ts
- _bmad-output/implementation-artifacts/15-3-accueil-calendar-card-calories-poids-montre-tiles.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

## Change Log

- 2026-09-24 — Story 15.3 implemented: v2 Accueil (calendar card, Calories / Poids / Séances / Montre tiles).
- 2026-09-24 — Code review: 1 high + 9 findings fixed (projected days, offline calories & events, loading states, DST, a11y/copy), 2 deferred. Status → done.
