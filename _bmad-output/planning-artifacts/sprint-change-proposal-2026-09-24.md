---
title: Sprint Change Proposal — NEXUS v2 redesign (navigation & identity)
date: 2026-09-24
status: approved
approved: 2026-09-24 (Mel)
source: ux-designs/ux-NEXUS-2026-09-24/ (DESIGN.md + EXPERIENCE.md, status final, commit 9b26f13)
mode: batch (Mel, 2026-09-24)
---

# Sprint Change Proposal: NEXUS v2 Redesign (Epic 15)

## 1. Issue Summary

**Problem statement:** after Epics 12–14, the mobile app's navigation no longer holds together.
In Mel's words: "4 grands menus au bas de la page, et le reste des menus est totalement en vrac,
dispatché un peu partout" (DL-V2-5). Concretely, in the current mobile shell
(`apps/mobile/app/(tabs)/_layout.tsx`: Dashboard · Capture · Santé · Habitudes):

1. **Scattered entry points.** Profile, Settings, Search and Chat hang off header icons on the
   Dashboard; Health Connect data, exercise progression, calendar, graph and people are stack
   screens with no stable home.
2. **Santé is three apps behind one tab** (Nutrition / Poids / Entraînement segments), and training
   has outgrown it.
3. **Duplicates:** Dashboard ↔ Santé cards (Entraînement, Calories, estimated weight); three
   entry points to exercise progression.
4. **Identity drift:** the 2026-06-18 identity (warm editorial, per-module category colors) was
   extended ad hoc; Mel now wants a minimal, sporty, black + orange look, dark by default.

**Issue type:** New requirement from the product owner (strategic UX redesign), prepared with a
full `bmad-ux` workshop.

**Evidence:** `_bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-09-24/` — 30 logged
decisions (`.decision-log.md`, DL-V2-1 … DL-V2-30), approved key screens (`mockups/key-screens-1.html`,
DL-V2-22), final `DESIGN.md` + `EXPERIENCE.md`. The redesign TODO in
`implementation-artifacts/session-handoff.md` lists the problems above.

**Decisions already taken with Mel (bmad-ux, 2026-09-24):**
- Mobile first — "principalement pour ne pas dire exclusivement sur téléphone" (DL-V2-3); web parity deferred (DL-V2-27).
- Bottom bar **Accueil · Santé · Sport · Esprit · Menu**; Menu = grid of every destination with "Aller à… ou rechercher"; **no "+" button** (DL-V2-13).
- Quick capture = Android home-screen widget + Esprit (DL-V2-14) → PRD FR-22 relaxed.
- Accueil = calendar (day + week), calories + macros ring, weight sparkline, workout-progress chart (3 routines, Vol · Force · %), watch tile; habits and notes off Accueil for now (DL-V2-6, 16, 17, 20).
- Black/graphite + single ember orange `#FF6B1A`, dark default + light + follow-phone (DL-V2-9, 12, 21); orange only — per-module colors retired (DL-V2-25); system font (DL-V2-26); outline icon set (DL-V2-27); "tu" everywhere (DL-V2-23); sync dot in every space header (DL-V2-24).
- No Reviewer Gate on the UX spines (DL-V2-28).

## 2. Impact Analysis

### Epic Impact
- **Epics 1–13 (done):** no reopening. Their features all survive; only where they are reached
  and how they look changes. Every current capability is mapped to a new place in
  `EXPERIENCE.md` → Surface inventory ("no capability is dropped").
- **Epic 8 (Dashboard, done):** its mobile dashboard is **replaced** by Accueil inside Epic 15;
  the API `dashboard-service` is reused as is.
- **Epic 10 (Offline & Sync, done):** `SyncStatusBar` (UX-DR8) and the tab badge are replaced by
  the per-space sync dot; sync logic untouched.
- **Epic 2 (Quick Capture):** the Capture tab, FAB and `CaptureSheet` (UX-DR9, UX-DR10) leave the
  shell; note / dream entry moves to Esprit; widgets unchanged in behavior.
- **Epic 14 (Recettes, in progress — 14.1 in review):** **not blocked.** By Mel's choice the
  redesign starts now; 14.1's review happens later, on the redesigned Nutrition screens
  (the recipe logic is not touched by Epic 15, only its entry point and styling).
- **New Epic 15 (Refonte v2 — navigation & identité):** 8 stories, mobile only.
- **Epic List housekeeping:** Epics 13 and 14 have detail sections in `epics.md` but are
  missing from the Epic List summary — added with Epic 15.

### Artifact Conflicts
- **PRD:** FR-21, FR-8, FR-22, UJ-4 amended (DL-V2-6, DL-V2-14, DL-V2-27); glossary "Dashboard";
  §4.1 description; §5 / §6.2 "dark mode deferred to V2" is contradicted (dark mode ships now);
  web redesign added to deferred scope.
- **Architecture:** mobile frontend section — theme provider with appearance override,
  token set v2, navigation structure, icon library, client-side workout-progress series.
  Web section — notes that the web keeps the 2026-06-18 identity until its own redesign.
  No data model, API or sync change.
- **UX:** `ux-NEXUS-2026-06-18` stays the reference for **web**; `ux-NEXUS-2026-09-24` supersedes
  it for **mobile**. In `epics.md`, UX-DR3/4/8/9/10 are superseded on mobile.
- **Other:** no infrastructure, migration or deployment change. No new native module
  (`react-native-svg` 15.15.4 is already installed) → verification via local bundle / local
  Android build, no EAS build required unless a story adds a native dependency.
  `session-handoff.md` updated at the end. No mobile test suite exists (0 test files):
  verification = typecheck + `expo export:embed` + Mel on device.

### Technical Impact (mobile)
- `src/theme/tokens.ts` (218 lines) and `useTheme.ts`: new palette, `cat*` colors removed
  (48 usages across screens), appearance override. 79 files use `useTheme()` and **0 raw hex
  literals** outside the theme → the retheme is centralized.
- `app/(tabs)/`: `capture.tsx`, `habits.tsx` leave the tab bar; new `sport.tsx`, `esprit.tsx`,
  `menu.tsx`; `index.tsx` rebuilt as Accueil; `sante.tsx` loses its Entraînement segment.
- 34 "vous/votre/vos" occurrences in `.tsx` → "tu".

## 3. Recommended Approach

**Selected: Option 1 — Direct Adjustment (new standalone Epic 15), mobile only.**

- **Rollback (Option 2): not viable / not needed.** Nothing shipped is wrong; features stay,
  presentation changes.
- **MVP review (Option 3): not needed.** No feature is removed; three PRD items are amended to
  match Mel's decisions, and dark mode moves *into* scope.
- **Order inside the epic:** theme foundation first (every later story builds on tokens + icons),
  then the shell (so every screen is reachable from day one of the new navigation), then each
  space. Each story leaves the app fully usable — "tout doit rester accessible".
- **Web:** untouched in Epic 15. A later epic mirrors the IA as a sidebar when Mel asks for it.

**Effort:** High (8 stories; every mobile screen restyled, one new chart computation, exercise
catalog management brought to mobile). **Risk:** Low–medium — no backend, schema or sync change;
the theme is already centralized. Main risks: regressions in rarely used screens after the
navigation move (mitigated by the surface inventory used as a checklist in Story 15.2), and
contrast in light mode (values measured in DESIGN.md).

## 4. Detailed Change Proposals

### 4.1 PRD — `prds/prd-NEXUS-2026-06-18/prd.md`

**Front matter:** `updated: 2026-09-23` → `updated: 2026-09-24`.

**§2.2 UJ-4 — rewrite:**

OLD:
```
- **UJ-4. Mel checks his day from the dashboard.** Dashboard shows today's Events, pending Habits, nutrition totals, and latest Notes. He marks two Habits complete without leaving the screen.
```
NEW:
```
- **UJ-4. Mel checks his day from the dashboard.** The Dashboard (Accueil) shows today's Event and the week ahead, calories and macros remaining, his weight trend, his workout progress and his watch data — everything read without searching. *(Amended 2026-09-24 — habits and latest notes are off the Dashboard for now; see sprint-change-proposal-2026-09-24.md, UX DL-V2-6.)*
```

**§3 Glossary — `Dashboard`:**

OLD: `- **Dashboard** — The home surface aggregating today's summary: pending Habits, upcoming Events, latest Notes, nutrition totals, and active Streaks.`
NEW: `- **Dashboard** — The home surface ("Accueil" on mobile) aggregating today's summary: today's and upcoming Events, nutrition totals vs. targets, weight trend, workout progress and watch activity.`

**§4.1 Description — amend:**

OLD: `...Available from the Dashboard, all main screens, and as a mobile home-screen widget...`
NEW: `...Available on web from the Dashboard and main screens; on mobile, from the home-screen widget and the Esprit space...`

**§4.3 FR-8 — amend:**

OLD: `Mel can mark a Habit as completed or skipped for the current day from the Dashboard or the Habits screen.`
NEW: `Mel can mark a Habit as completed or skipped for the current day from the Habits screen (and from the web Dashboard). *(Amended 2026-09-24 — not on the mobile Dashboard for now, DL-V2-6.)*`

**§4.7 FR-21 — rewrite:**

OLD:
```
The Dashboard displays: pending Habits for today, today's Events + next 7 days, latest Notes (last 3), daily nutrition totals vs. targets, and active Streaks.
```
NEW:
```
The Dashboard displays: today's Events + next 7 days, daily nutrition totals vs. targets (calories remaining + macros), the weight trend (estimated weight), workout progress per routine, and the watch's daily activity (steps, sleep, active kcal). *(Amended 2026-09-24 — pending Habits, active Streaks and latest Notes leave the mobile Dashboard for now, DL-V2-6 / DL-V2-20; the web Dashboard keeps its current widgets until the web redesign.)*
```
Consequences unchanged (load ≤ 2 s; each widget independent).

**§4.7 FR-22 — rewrite:**

OLD: `A prominent Quick Capture button is accessible from the Dashboard without scrolling on any screen size.`
NEW:
```
Quick Capture is reachable in one step: on mobile from the Android home-screen widget (FR-4) and the Esprit space's compose field; on web from the Dashboard's Quick Capture button. *(Amended 2026-09-24 — no permanent capture button in the mobile shell, DL-V2-13 / DL-V2-14.)*

**Consequences (testable):**
- From the phone's home screen, a Note can be saved without opening the app.
- In the app, Esprit → Notes opens with the compose field visible without scrolling.
```

**§4.9 FR-27:** unchanged — satisfied by a sync dot in the header of every mobile space (DL-V2-24).

**§5 Non-Goals, last paragraph — amend:**

OLD: `Feature scope that is deferred (not absent by principle): configurable Dashboard widget layout, offline Idea Graph, dark mode, Japanese learning module, life timeline — all V2 or later.`
NEW: `Feature scope that is deferred (not absent by principle): configurable Dashboard widget layout, offline Idea Graph, Japanese learning module, life timeline — all V2 or later. (Dark mode ships in V1 on mobile since 2026-09-24.)`

**§6.1 In Scope — add:**
`- Mobile visual identity v2: dark by default (plus light and follow-phone), single orange accent, navigation Accueil · Santé · Sport · Esprit · Menu`

**§6.2 Deferred — amend / add rows:**
- `| Dark mode / theme customisation | V2 |` → `| Theme customisation beyond dark / light / follow-phone | V2 |`
- add `| Web redesign to the v2 identity and navigation (parity: weight, profile, watch pages) | After Epic 15 |`

### 4.2 Architecture — `architecture.md`

**§ Frontend Architecture — Mobile — add a "Theme & navigation (v2, 2026-09-24)" block:**
```
Theme (source of truth: ux-designs/ux-NEXUS-2026-09-24/DESIGN.md):
- src/theme/tokens.ts mirrors DESIGN.md v2: dark set (default) + light set, single accent
  #FF6B1A with on-accent #121316, accent-text #B8440A in light, series-1…5, ok, alert.
  The per-module cat* colors are removed (DL-V2-25).
- A ThemeProvider (React context) resolves the scheme from the appearance preference
  'dark' | 'light' | 'system' (default 'dark'), stored in WatermelonDB localStorage like the
  other local prefs (training-prefs.ts, health-sync.ts). useTheme() keeps its signature and
  reads the context — call sites unchanged (as anticipated by the DL-UX-1 comment).
- Type: platform system font, no bundled font (DL-V2-26). Icons: one outline icon library
  over the existing react-native-svg (e.g. lucide-react-native; pure JS, no native build).

Navigation (expo-router):
- app/(tabs)/: index (Accueil) · sante · sport · esprit · menu. capture.tsx and habits.tsx
  leave the tab bar; Habitudes, Calendrier, Personnes, Profil, Réglages are stack screens
  reached from Menu.
- Spaces show sub-tabs as a segmented control (Santé: Nutrition · Poids; Sport: Séances ·
  Progression; Esprit: Notes · Rêves · Graphe · Recherche); the last-used sub-tab is kept
  in memory for the session.
- SyncStatusBar and the tab badge are replaced by a SyncDot in every space header,
  fed by the existing sync.store (synced / syncing / offline).

Workout-progress series (Accueil Séances tile + Sport "Volume par séance"):
- Computed client-side from local WatermelonDB workouts (offline-first): per routine
  (workout name), per session — volume (Σ kg × reps of completed sets), average estimated
  1RM (Epley, same formula as the API progression endpoint), and % change vs. the routine's
  first session. Pure function in src/lib/, unit-testable. No API change.
```

**§ Frontend Architecture — Web — append to "Design tokens in Tailwind":**
`The web keeps the 2026-06-18 identity until its own redesign; mobile follows ux-NEXUS-2026-09-24 (DESIGN.md v2).`

### 4.3 UX

- `ux-designs/ux-NEXUS-2026-09-24/` is the mobile reference (final). No edit needed.
- `ux-designs/ux-NEXUS-2026-06-18/DESIGN.md` and `EXPERIENCE.md`: add one line at the top —
  `> Mobile superseded by ux-NEXUS-2026-09-24 (2026-09-24). Still the reference for the web app.`

### 4.4 Epics — `epics.md`

**§ UX Design Requirements — append:**
```
UX v2 (mobile, 2026-09-24): ux-designs/ux-NEXUS-2026-09-24/DESIGN.md + EXPERIENCE.md are the
mobile reference. On mobile they supersede UX-DR3 (ring colors), UX-DR4 (category chips —
category colors retired), UX-DR8 (SyncStatusBar → per-space sync dot), UX-DR9 (FAB — removed),
UX-DR10 (CaptureSheet → Esprit compose field). UX-DR1/2/17 remain web-only references.
```

**§ FR Coverage Map — append to existing lines:**
```
FR-8:  ... ; Epic 15 — mobile check-in moves to Menu → Organisation → Habitudes
FR-21: ... ; Epic 15 — mobile Accueil (calendar, calories, weight, workout progress, watch)
FR-22: ... ; Epic 15 — mobile quick capture = widget + Esprit compose field (FR-22 amended)
FR-27: ... ; Epic 15 — per-space sync dot replaces SyncStatusBar on mobile
```

**§ Epic List — add (13 and 14 were missing from the summary):**
```
### Epic 13: Bilan énergétique & santé connectée
Mel sees his estimated weight day by day and his watch's activity arrives through Health Connect.
**FRs covered:** — (extends FR-14 / weight tracking; added 2026-09-24 without correct-course)

### Epic 14: Recettes (nutrition)
Mel can create recipes and add N portions of one to a meal.
**FRs covered:** FR-12 (extension)

### Epic 15: Refonte v2 — navigation & identité (mobile)
Mel finds everything in a logical place — Accueil · Santé · Sport · Esprit · Menu — in a
minimal black + orange app, dark by default, with his day readable at a glance.
**FRs covered:** FR-8, FR-21, FR-22 (amended), FR-27
**Source:** sprint-change-proposal-2026-09-24.md, ux-designs/ux-NEXUS-2026-09-24/
```

**New Epic 15 stories:**
```
### Story 15.1: Theme v2 foundation — tokens, appearance, icons, voice
tokens.ts + useTheme on DESIGN.md v2 (dark default, light, follow-phone via a ThemeProvider;
preference in WatermelonDB localStorage); cat* colors removed and their call sites mapped to
neutral / accent; Réglages → Apparence (Sombre · Clair · Comme le téléphone); outline icon
library replacing TabIcon glyphs and emoji; home-screen widgets restyled; "vous" → "tu"
across the app (34 occurrences). App looks v2 everywhere; navigation unchanged yet.

### Story 15.2: Navigation shell — bottom bar, Menu grid, space headers, sync dot
Tabs Accueil · Santé · Sport · Esprit · Menu; Menu grid (Santé, Sport, Esprit, Organisation,
Compte) with "Aller à… ou rechercher" (filters destinations; submit → Esprit → Recherche);
SpaceHeader (title + segmented sub-tabs + SyncDot: green synced · orange syncing · grey
offline); Capture/Habitudes tabs, FAB, SyncStatusBar and Dashboard header icons removed.
Every row of EXPERIENCE.md's surface inventory reachable — used as the story's checklist.
Sport/Esprit spaces may host the existing screens as-is until 15.5–15.7.

### Story 15.3: Accueil — calendar card, Calories, Poids, Montre tiles
Header (date, "Aujourd'hui", sync dot); calendar card (week strip, event dots, today's event,
week highlights); Calories tile (ring = remaining kcal, macro gauges, over goal = "kcal en
trop" in alert); Poids tile (estimated weight, sparkline, delta green toward the Profil goal,
neutral otherwise); Montre tile (steps, sleep, active kcal); each tile a shortcut (DL-V2-15);
independent loading/error per tile; missing-profile / no-data prompts.

### Story 15.4: Workout-progress series and Séances tile
Pure lib computing per-routine series (volume, average e1RM, % since first session) from
local workouts; Séances tile with up to 5 series and the "Vol · Force · %" pill (remembered
between launches, tapping the pill never leaves Accueil); same chart as the Sport
"Volume par séance" card.

### Story 15.5: Santé space — Nutrition · Poids
Nutrition: summary card (ring, Objectif − Aliments + Exercice, "Modifier les objectifs"),
"Ajouter un repas" + "Recettes", MES RECETTES section, meal rows with per-meal "+".
Poids: weigh-ins, estimated weight chart, watch section (content of health/activity.tsx
moved here; the standalone screen removed). Entraînement segment removed from Santé.

### Story 15.6: Sport space — Séances · Progression, exercise catalog on mobile
Séances: "▶ Démarrer une séance", "Volume par séance" card, "CETTE SEMAINE · n SÉANCES" list
with "Refaire"; active session full-screen (bottom bar hidden), restyled. Progression:
exercise list → progression detail (single home, other entry points removed); exercise
catalog management on mobile (add, rename, archive, tracking type, rest) on the existing
exercises API, offline-capable like the rest of training data.

### Story 15.7: Esprit space — Notes · Rêves · Graphe · Recherche
Notes with compose field ("Nouvelle note…" + mic → voice note); Rêves list/detail/new;
Graphe; Recherche; Chat placeholder hidden (future Esprit sub-tab, DL-V2-19). Capture tab
content fully absorbed.

### Story 15.8: Organisation & Compte screens, accessibility and consistency pass
Calendrier, Habitudes (check-in), Personnes, Profil, Réglages (Apparence · Santé connectée ·
Adresse du serveur) restyled under Menu; TalkBack labels (ring, gauges, tiles, pill, sync
dot), 48 dp targets, font scale, contrast spot-check in both modes; final sweep of leftover
old tokens / emoji / "vous"; local Android build tested by Mel.
```
Full Given/When/Then acceptance criteria are produced by `bmad-create-story` for each story.

## 5. Implementation Handoff

**Scope classification: Moderate** — new epic plus PRD/architecture/epics amendments and
backlog update; no fundamental replan, no backend change.

1. **Apply the edits above** to `prd.md`, `architecture.md`, `epics.md`, and the one-line
   notice in `ux-NEXUS-2026-06-18/{DESIGN,EXPERIENCE}.md`.
2. **`sprint-status.yaml`:** add `epic-15: backlog` with its 8 stories at `backlog`;
   Epic 14 stays `in-progress` (14.1 `review`, reviewed later on the new screens).
3. **`session-handoff.md`:** mark the correct-course done; next = Story 15.1.
4. **Per story:** `bmad-create-story` → `bmad-dev-story` → review (read-only Explore agents) →
   done → commit; Prettier with explicit options; `expo export:embed` local bundle before
   calling a story finished; local Android build (`prebuild --clean` + `gradlew assembleDebug`)
   when Mel tests on the phone.
5. **Next step:** `bmad-create-story` for Story 15.1.

**Success criteria:** on his phone, Mel opens NEXUS on a dark, black + orange Accueil and reads
his day (event, kcal remaining, weight, workout progress, watch) without a tap; every
feature that existed before Epic 15 is reachable through the bottom bar or the Menu grid;
logging a meal, running a session and dictating a note (widget or Esprit) take no more steps
than before; light mode and "Comme le téléphone" work; no data, sync or API regression.
