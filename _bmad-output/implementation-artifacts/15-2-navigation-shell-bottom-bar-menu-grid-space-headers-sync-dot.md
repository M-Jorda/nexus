---
baseline_commit: 16a4f9a5f2e397f8b44c1ce855bbb348e8bca33a
---

# Story 15.2: Navigation shell — bottom bar, Menu grid, space headers, sync dot

Status: done

## Story

As Mel,
I want the app organised as **Accueil · Santé · Sport · Esprit · Menu**, with a Menu that lists every destination and a sync dot on every screen,
so that nothing is "en vrac" anymore and I can reach anything in one or two taps.

**Scope:** the shell only. Existing screen *contents* are reused as they are (restyled later: Accueil 15.3–15.4, Santé 15.5, Sport 15.6, Esprit 15.7, Organisation/Compte 15.8). **Every capability of the current app must stay reachable** (EXPERIENCE.md → Surface inventory is the checklist). Mobile only.

## Acceptance Criteria

1. **Bottom bar.** Five tabs, icon over label: **Accueil · Santé · Sport · Esprit · Menu** (lucide via `Icon`: `House`, `Heart`, `Dumbbell`, `Brain`, `Menu`). Bar on `surfaceRaised` with a top hairline, height 64 + safe-area inset, labels 12 px; active = `accentText`, inactive = `inkSecondary`. The Capture and Habitudes tabs are gone. No "+" button anywhere (FAB removed).
2. **Space header.** Every tab screen starts with a `SpaceHeader`: the space title (22/700, `inkPrimary`) and the **sync dot** right-aligned. Accueil shows a date line above "Aujourd'hui" (e.g. "Jeudi 24 septembre", `inkSecondary`). Tab screens have no navigator header (`headerShown: false`).
3. **Sync dot.** 8 px dot, three states from `sync.store`: **offline** (`!isOnline`) → grey `inkSecondary`, label "Hors ligne"; **in progress** (`syncState === 'syncing'`, or `pendingCount > 0`, or `syncState === 'error'` while online) → `accent`, label "Synchronisation…"; otherwise **synced** → `success`, label "Synchronisé". Not a tap target; `accessibilityLabel` carries the state. Also rendered as `headerRight` on every pushed stack screen that has a header (root Stack `screenOptions`). `SyncStatusBar` and the tab badge are deleted.
4. **Segmented control.** A reusable `SegmentedControl` (v2 visual: `surfaceOverlay` container, radius 12, equal-width segments, active = `accent` fill + bold `accentForeground` text, radius 9; inactive `inkSecondary`; each segment ≥ 48 dp high via hit slop or padding; `accessibilityRole="tab"` + selected state) replaces the underline tabs of `sante.tsx` and `capture.tsx`.
5. **Santé** = sub-tabs **Nutrition · Poids** (existing `NutritionSegment` / `PoidsSegment`). The Entraînement segment moves out of Santé.
6. **Sport** (new tab) = sub-tabs **Séances · Progression**. Séances = the existing `WorkoutsSegment` (start, redo, resume, history). Progression = a read-only list of the exercise catalog (non-archived, A→Z, from `trainingRepo.listExercises()`), each row opening `/exercises/[id]`; empty state "Aucun exercice pour l'instant." (catalog management comes in 15.6).
7. **Esprit** (new tab) = sub-tabs **Notes · Rêves · Graphe · Recherche**. Notes / Rêves = the existing `NotesSegment` / `DreamsSegment` from `capture.tsx`. Notes starts with a compose row "Nouvelle note…" (a `surfaceRaised` field-looking pressable with a `mic` icon) that opens the existing `CaptureSheet` — this replaces the FAB. Graphe and Recherche render the existing graph and search screens' content. Chat is not shown (DL-V2-19; `app/chat.tsx` stays as a route, unreachable from the UI — as the redesign decided).
8. **Menu** (new tab). Top: a search field "Aller à… ou rechercher" (`surfaceOverlay`, radius 12, `search` icon): typing filters the tiles by label (accent-insensitive); submitting a non-empty query opens Esprit → Recherche with that query. Below: groups **SANTÉ** (Nutrition, Poids) · **SPORT** (Séances, Progression) · **ESPRIT** (Notes, Rêves, Graphe, Recherche) · **ORGANISATION** (Calendrier, Habitudes, Personnes) · **COMPTE** (Profil, Réglages): uppercase group titles (`inkSecondary`, 11/700, letter-spacing), 4-column grid of tiles (`surfaceOverlay`, radius 14, outline icon over a 12 px label, min 72 dp high). Each tile navigates to the table in Dev Notes.
9. **Deep sub-tab links.** `/sante?tab=poids`, `/sport?tab=progression`, `/esprit?tab=recherche&q=…` open the space on that sub-tab (and prefill the search). Switching tabs keeps each space's last sub-tab for the session; tapping the active bottom tab returns to that space's root.
10. **Habitudes** moves to a stack route `app/habits/index.tsx` (title "Habitudes"), unchanged content; `habits/[id]` still works.
11. **Accueil** keeps the current dashboard content for now, minus the header icon cluster (search, chat, profile, settings) and minus `SyncStatusBar`; every in-app link that pointed to `/capture` or the old tabs points to the new place (see table).
12. **Nothing lost.** Every row of EXPERIENCE.md's Surface inventory is reachable (walk it; list in Completion Notes). Widgets and their modals (`widget-capture`, `widget-new-event`) unchanged. Full-screen workout (`/workouts/[id]`) still hides the bottom bar.
13. `tsc --noEmit` clean, Prettier (explicit options) on new files only, Android bundle builds. No native change → no rebuild needed.

## Tasks / Subtasks

- [x] **T1 — Shell components** (AC 2, 3, 4): `src/components/ui/SyncDot.tsx`, `src/components/ui/SpaceHeader.tsx` (props: `title`, optional `dateLine`, optional `right` extra node), `src/components/ui/SegmentedControl.tsx` (generic `<T extends string>` options + value + onChange). Add the lucide icons needed to `Icon.tsx` (`House`, `Dumbbell`, `Brain`, `Menu`, `Calendar`, `Users`, `NotebookPen`, `Moon`, `Waypoints`, `Scale`, `Utensils`, `CircleCheck`, `User`, `Settings` already there) — verify each name exists in the installed lucide types.
- [x] **T2 — Tabs layout** (AC 1, 3): rewrite `app/(tabs)/_layout.tsx` with the 5 tabs (`index`, `sante`, `sport`, `esprit`, `menu`), `headerShown: false`, v2 bar style; remove the badge. Delete `app/(tabs)/capture.tsx` and `app/(tabs)/habits.tsx` after moving their content.
- [x] **T3 — Santé** (AC 4, 5, 9): `SegmentedControl` with Nutrition · Poids; read `tab` param; remove the workouts segment import.
- [x] **T4 — Sport** (AC 6, 9): `app/(tabs)/sport.tsx` + `src/components/sport/ExerciseListPane.tsx` (useQuery with `[...TRAINING_KEY, 'exercises']`, `trainingRepo.listExercises()`).
- [x] **T5 — Esprit** (AC 7, 9): move `NotesSegment` / `DreamsSegment` (and their styles) from `capture.tsx` into `src/components/esprit/NotesPane.tsx` / `DreamsPane.tsx`; compose row + `CaptureSheet`; extract the bodies of `app/graph/index.tsx` and `app/search.tsx` into `src/components/esprit/GraphPane.tsx` / `SearchPane.tsx` (the routes keep rendering them, so deep links still work); `app/(tabs)/esprit.tsx` with the four sub-tabs; `SearchPane` accepts an `initialQuery`.
- [x] **T6 — Menu** (AC 8): `app/(tabs)/menu.tsx` with the filterable grid; destinations table below.
- [x] **T7 — Habitudes route** (AC 10): `app/habits/index.tsx` (content of the old tab); register `habits/index` in the root Stack with title "Habitudes".
- [x] **T8 — Sync dot everywhere + remove old status UI** (AC 3, 11): root Stack `screenOptions.headerRight: () => <SyncDot />`; delete `SyncStatusBar.tsx` and `QuickCaptureFab.tsx` (check no other importer); Accueil: `SpaceHeader` with date line, header icons removed, links updated.
- [x] **T9 — Verify** (AC 12, 13): walk the Surface inventory; `tsc`; Prettier only on new files (see Dev Notes — many existing files are not Prettier-clean); bundle.

## Dev Notes

### Sources
- `ux-designs/ux-NEXUS-2026-09-24/EXPERIENCE.md` → Information Architecture (Shell, Menu grid, Surface inventory), Component Patterns (Bottom bar, Segmented control, Sync indicator, Menu grid), State Patterns (Synced / In progress / Offline), Implementation notes (dot 8 px, no swipe).
- `DESIGN.md` → Components (Bottom bar, Screen header, Sync indicator, Segmented control, Menu search, Menu group title + menu tile) and tokens (`bottom-bar-height 64`, `rounded.control 12`, `rounded.segment 9`, `rounded.menu-tile 14`, `typography.screen-title 22/700`, `nav-label 12`).
- Architecture → Frontend Mobile → "Theme & navigation (v2)".

### Menu destinations (AC 8) and link updates (AC 11)

| Tile | Icon | Route |
|---|---|---|
| Nutrition | `utensils` | `/sante?tab=nutrition` |
| Poids | `scale` | `/sante?tab=poids` |
| Séances | `dumbbell` | `/sport?tab=seances` |
| Progression | `chart` | `/sport?tab=progression` |
| Notes | `notebook` | `/esprit?tab=notes` |
| Rêves | `moon` | `/esprit?tab=reves` |
| Graphe | `graph` (Waypoints) | `/esprit?tab=graphe` |
| Recherche | `search` | `/esprit?tab=recherche` |
| Calendrier | `calendar` | `/calendar` |
| Habitudes | `habits` (CircleCheck) | `/habits` |
| Personnes | `people` (Users) | `/people` |
| Profil | `profile` | `/profile` |
| Réglages | `settings` | `/settings` |

Existing `router.push` targets to update: `/capture` → `/esprit?tab=notes`; `/sante` from the dashboard's training card → `/sport`; any `/(tabs)/habits` or `/habits` stays `/habits` (now a stack route). `grep -rn "router.push\|href=" app src` and fix every stale one. Tab routes switch with `router.navigate('/sante?tab=poids')` (navigate, not push, so the tab is not stacked).

### Current state — files being modified
- `app/(tabs)/_layout.tsx`: 4 tabs + presence-only sync badge (`pendingCount`, `warning`); `TabIcon` names `dashboard|capture|sante|habits`. → 5 tabs; `TabIcon` either extended to the 5 names or replaced by `Icon` directly (then delete `TabIcon.tsx` if unused).
- `app/(tabs)/sante.tsx` (538 lines): `Segment = 'nutrition'|'workouts'|'poids'`, underline tabs, `NutritionSegment` / `PoidsSegment` defined in the file. Keep both functions in place; only the top control and segment set change. Preserve `sante.tsx`'s other behaviors (weigh-in add, targets sheet, offline banners, Health Connect link row).
- `app/(tabs)/capture.tsx` (294 lines): notes/dreams underline tabs, `QuickCaptureFab` + `CaptureSheet`; `NotesSegment({ onQuickCapture })` shows the notes list and an empty-state text "Appuie sur + pour capturer ta première pensée." → rewrite that empty text to point at the compose row ("Écris ta première note ci-dessus.").
- `app/(tabs)/index.tsx` (358 lines): dashboard; header icon row (search/chat/profile/settings), `SyncStatusBar`, metric cards linking to `/habits` and `/sante`, calendar card → `/calendar`, notes card → `/capture`, people → `/people`, `TrainingCard`.
- `app/(tabs)/habits.tsx` (139 lines) → `app/habits/index.tsx`.
- `app/_layout.tsx`: root Stack with protected groups; widget modals registered outside the auth groups (Story 10.7/10.8 — keep). Add `headerRight` SyncDot in `screenOptions` (the transparent widget modals have `headerShown: false`, unaffected).
- `sync.store.ts`: `isOnline`, `syncState: 'idle'|'syncing'|'synced'|'error'`, `pendingCount` (refreshed on sync transitions and on cold start in `_layout.tsx`) — keep the cold-start `refreshPendingCount()` call (it now feeds the dot instead of the badge).
- `app/graph/index.tsx` (99 lines), `app/search.tsx` (169 lines): no route params, no Stack options — their bodies can move into components as is.

### Guardrails
- Colors only through `useTheme()`; orange text/icons on the page = `accentText`; text on orange = `accentForeground`.
- **Prettier:** 39 existing mobile files are not Prettier-clean at HEAD (see 15.1 notes) — run Prettier (`--no-config --semi --single-quote --print-width 120 --trailing-comma all`) **only on new files**; hand-format edits in existing files to match the surrounding code.
- Bottom tabs keep their screens mounted → a space's sub-tab state survives tab switches for free; the `tab` param must only override it when present (react to param changes with an effect).
- French only, "tu". No new dependency.

### Testing
No mobile test suite. `tsc --noEmit`, Android bundle, and the Surface-inventory walk (code-level: every destination has a route and an entry point). Device check by Mel later (JS only, Metro reload).

### References
- [Source: planning-artifacts/sprint-change-proposal-2026-09-24.md#Story 15.2]
- [Source: ux-designs/ux-NEXUS-2026-09-24/EXPERIENCE.md#Information Architecture, #Component Patterns, #State Patterns]
- [Source: ux-designs/ux-NEXUS-2026-09-24/DESIGN.md#Components]
- [Source: implementation-artifacts/15-1-theme-v2-foundation-tokens-appearance-icons-voice.md#Completion Notes]

## Code Review (3 read-only reviewers: bug hunter, edge cases, acceptance audit — 2026-09-24)

Acceptance audit: 11/13 AC met, AC 9 and 11 partial (fixed below), AC 13 not run by the auditor (dev log: tsc + bundle pass). Surface inventory: no capability lost.

**Fixed:**
- [x] Accueil Calories card opened Santé on the last-used sub-tab (possibly Poids) → navigates to `?tab=nutrition`.
- [x] Menu search could be ignored when the same text was sent again, and an old search came back (with the keyboard) after switching Esprit sub-tabs → Esprit owns the query (`SearchPane` controlled mode, updated on each Menu submit via `n`), no autofocus inside Esprit (the `/search` route keeps it).
- [x] Android back from a space opened via the Menu always went to Accueil → `backBehavior="history"`.
- [x] Menu kept the keyboard and the filtered grid after leaving; tab bar rode above the keyboard → keyboard dismissed + filter reset on navigation, `tabBarHideOnKeyboard`.
- [x] "Habitudes" shown twice (Stack header + in-list title) → in-list title removed.
- [x] Notes compose row hidden while loading / on error → `NotesPane` wraps compose row + `NotesList` + sheet.
- [x] Exercise catalog read error looked like an empty catalog → error state with "Réessayer".
- [x] Segmented control label 13 → 12 (DESIGN `segment` token); stale `SyncStatusBar` comment in network-monitor.

**Dismissed (with reason):**
- Chat unreachable from the UI — intended: DL-V2-19 hides the draft until it becomes an Esprit sub-tab.
- "Tapping the active tab returns to the space root" (AC 9 clause) — spaces have no nested stack (pushed screens sit above the tab bar in the root Stack), so there is nothing to pop; resetting the sub-tab on re-tap would discard Mel's place for no benefit.

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (claude-opus-5-5) — bmad-dev-story, 2026-09-24

### Debug Log References

- `npx tsc --noEmit` → exit 0 after every task.
- `pnpm expo export:embed --eager --platform android --dev false …` → bundled, 3896 modules.
- JS only (no native change) → Metro reload on the phone, no rebuild.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- **Shell components:** `SyncDot` (offline grey / pending-syncing-error orange / synced green, spoken label), `SpaceHeader` (status-bar inset, title 22/700, optional date line, sync dot), generic `SegmentedControl<T>` (v2 visual, tab roles), `useSubTab` (sub-tab state + `?tab=` override; links carry a changing `n` so re-tapping the same Menu tile re-selects it). 12 lucide icons added to `Icon` (33 total).
- **Tabs:** Accueil · Santé · Sport · Esprit · Menu, `headerShown: false`, v2 bar (64 + inset, labels 12, active accentText / inactive inkSecondary); badge, Capture and Habitudes tabs removed.
- **Santé:** Nutrition · Poids via `SegmentedControl`; workouts moved out. **Sport:** Séances (`WorkoutsSegment`) · Progression (`ExerciseListPane`: local catalog A→Z → `/exercises/[id]`). **Esprit:** Notes · Rêves · Graphe · Recherche; `capture.tsx` split into `NotesPane` (compose row "Nouvelle note…" → `CaptureSheet`, replaces the FAB) and `DreamsPane` (compose row "Nouveau rêve…" → `/dreams/new`); `app/graph/index.tsx` and `app/search.tsx` moved (git mv) into `GraphPane` / `SearchPane` (`initialQuery`), the routes now re-export them. **Menu:** accent-insensitive filter, submit → Esprit → Recherche prefilled, 5 groups × 4-column tiles (≥ 72 dp). **Habitudes:** stack route `app/habits/index.tsx` (git mv).
- **Accueil:** `SpaceHeader` "Aujourd'hui" + date line (`dayLabel(todayDateKey())`) over the unchanged dashboard body; header icon cluster and `SyncStatusBar` removed; notes card → Esprit → Notes. Root Stack: `headerRight` sync dot on every pushed screen; `habits/index` registered.
- **Deleted:** `SyncStatusBar.tsx`, `QuickCaptureFab.tsx`, `TabIcon.tsx`, `app/(tabs)/capture.tsx`.
- **Surface inventory walk (AC 12):** every capability has an entry point — Accueil tab; Nutrition flows (ingredient search, barcode, recipes, targets) via Santé → Nutrition and the Calories card; weigh-ins, estimate and watch data via Santé → Poids; Health Connect / server / Apparence via Menu → Réglages; workouts via Sport → Séances and the Accueil training card; progression via Sport → Progression and the in-session chart button; notes and dreams (incl. creation) via Esprit and the widgets; graph and search via Esprit, Menu and the Accueil preview; calendar, habits, people, profile via Menu (and Accueil cards); chat hidden as decided (DL-V2-19); login `router.replace('/(tabs)')` still lands on Accueil.
- **Formatting:** Prettier only on new files and on files that were Prettier-clean; `index.tsx` / `sante.tsx` (not clean at HEAD) edited by hand, new long line wrapped.
- **Not verified by me:** the device pass (Mel, after a Metro reload).

### File List

- apps/mobile/app/(tabs)/_layout.tsx
- (deleted) apps/mobile/app/(tabs)/capture.tsx
- (new) apps/mobile/app/(tabs)/esprit.tsx
- apps/mobile/app/(tabs)/index.tsx
- (new) apps/mobile/app/(tabs)/menu.tsx
- apps/mobile/app/(tabs)/sante.tsx
- (new) apps/mobile/app/(tabs)/sport.tsx
- apps/mobile/app/_layout.tsx
- (new) apps/mobile/app/graph/
- apps/mobile/app/habits/index.tsx
- (new) apps/mobile/app/search.tsx
- (deleted) apps/mobile/src/components/capture/QuickCaptureFab.tsx
- (new) apps/mobile/src/components/esprit/DreamsPane.tsx
- apps/mobile/src/components/esprit/GraphPane.tsx
- (new) apps/mobile/src/components/esprit/NotesPane.tsx
- apps/mobile/src/components/esprit/SearchPane.tsx
- (new) apps/mobile/src/components/sport/
- apps/mobile/src/components/ui/Icon.tsx
- (new) apps/mobile/src/components/ui/SegmentedControl.tsx
- (new) apps/mobile/src/components/ui/SpaceHeader.tsx
- (new) apps/mobile/src/components/ui/SyncDot.tsx
- (deleted) apps/mobile/src/components/ui/SyncStatusBar.tsx
- (deleted) apps/mobile/src/components/ui/TabIcon.tsx
- (new) apps/mobile/src/hooks/useSubTab.ts
- _bmad-output/implementation-artifacts/15-2-navigation-shell-bottom-bar-menu-grid-space-headers-sync-dot.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

## Change Log

- 2026-09-24 — Story 15.2 implemented: 5-tab shell, Menu grid, space headers with sync dot, Sport and Esprit spaces, Habitudes as a Menu destination.
- 2026-09-24 — Code review: 8 findings fixed (Calories link, Menu search/keyboard, back behaviour, habits title, notes compose row, catalog error, nits), 2 dismissed with reason. Status → done.
