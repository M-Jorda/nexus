---
name: NEXUS
status: final
sources:
  - planning-artifacts/prds/prd-NEXUS-2026-06-18/prd.md
  - planning-artifacts/ux-designs/ux-NEXUS-2026-06-18/DESIGN.md
created: 2026-06-18
updated: 2026-09-23
---

> Mobile superseded by `ux-NEXUS-2026-09-24` (2026-09-24). Still the reference for the web app.

# NEXUS — Experience Spine

> Visual identity lives in `DESIGN.md`; this spine owns how it works. Cross-references use `{path.to.token}` syntax. Spines win over any mock on conflict.

## Foundation

**Surfaces:** Web (Vue.js 3, PC browser) + Mobile (React Native / Expo, iOS and Android). No shared UI system — web uses custom components on Tailwind; mobile follows platform conventions (iOS HIG / Android Material 3). `DESIGN.md` is the visual identity contract for both.

**Color scheme:** System default (OS dark/light preference), user-overridable in Settings. All state patterns below apply to both modes.

**Offline posture:** Mobile is offline-first. Every create operation works without a network connection. Sync is automatic and silent when the PC backend is reachable on the local network. The experience must never block the user on connectivity.

## Information Architecture

### Web (PC)

| Surface | Reached from | Purpose |
|---|---|---|
| Dashboard | App open (default) | Today's summary: habits, events, nutrition, notes, streaks, Idea Graph section |
| Notes | Left sidebar | Note list + detail view |
| Dreams | Left sidebar | Dream journal list + detail view |
| Habits | Left sidebar | Habit list + check-in + heatmap calendar |
| Nutrition | Left sidebar | Daily meal diary + ingredient search |
| Workouts | Left sidebar | Session log list + detail |
| Calendar | Left sidebar | Monthly + weekly event views |
| Idea Graph | Dashboard section (also sidebar shortcut) | Interactive full-screen graph exploration |
| Settings | Gear icon — top-right header | Preferences, categories, colours, account, sync |

Left sidebar: fixed 240px, collapsible to icon-only rail. Navigation items grouped: **Home** (Dashboard) · **Capture** (Notes, Dreams) · **Track** (Habits, Nutrition, Workouts) · **Organise** (Calendar, Graph) · **Settings**.

### Mobile

| Surface | Reached from | Purpose |
|---|---|---|
| Dashboard | Tab bar — 🏠 | User-configurable widget stack: Habitudes, Notes, Rêves, Nutrition, Poids, Entraînement, Calendrier, Idea Graph. Add / remove / reorder freely; layout is remembered per device. Mobile only — web keeps its fixed 2-column layout. |
| Capture Sheet | FAB (any screen) | Quick text or voice note — bottom sheet |
| Capture Hub | Tab bar — ✏️ | Notes list + Dreams list (segmented control at top) |
| Santé Hub | Tab bar — 📊 | Nutrition diary + Workout log (segmented control at top) |
| Habits | Tab bar — ✅ | Habit list with check-in; streak counter per habit; heatmap on detail |
| Calendar | Dashboard event widget → tap | Monthly/weekly calendar view; full-screen |
| Idea Graph | Dashboard mini graph → tap | Full-screen interactive graph (requires PC connection) |
| Settings | ⚙️ gear — top-right header | Preferences, colours, account, sync |
| Ingredient Search | From Nutrition diary | Fullscreen search + barcode scan |
| Workouts list | Santé Hub — Entraînement segment | Sessions grouped by week ("CETTE SEMAINE · 2 séances", "SEMAINE DU 15 SEPT. · 3 séances"), newest first; row = name · day · duration · exercise count (distance instead for a cardio-only session). "+ Nouvelle séance" in the header. "Séance en cours · Reprendre" banner on top while a session is unfinished (DL-UX-16) |
| Start sheet | "+ Nouvelle séance" | Bottom sheet: **Vide** or **Refaire…** (recent finished sessions). Vide starts immediately under an automatic name "Séance du 23 sept." (renamable later); Refaire keeps the source name. While a session is unfinished the sheet only offers **Reprendre** or **Terminer « … »** — never a second concurrent session |
| Active Session | Start sheet, "Reprendre", widget | Full-screen logging as a **collapsible exercise list** (several can be open at once), session stopwatch in the header, rest timer bar at the bottom, **Terminer** (DL-UX-15). Screen kept awake |
| Workout Detail | Tap a past session | Read view of exercises + completed sets, effort and note; **Refaire**, **Modifier** (reopens the Active Session layout without rest timer or stopwatch; name, date, effort, note editable in its header) + **Supprimer** |
| Exercise Progression | Tap an exercise name (session or detail) | Progression **curve** of the exercise's key metric (FR-31) + per-session history below |
| Dream Entry | From Capture Hub or widget | Structured dream form — full screen |
| Habit Detail | From Habits row | Heatmap, streak history, Modifier + Archiver buttons |
| Entry Detail | From any list row | Full content view, Modifier + Supprimer buttons |

Bottom tab bar: **Dashboard · Capture · Santé · Habitudes**. Settings reachable from the header gear on every tab. Calendar and Graph reachable via Dashboard widget taps.

→ Layout references: [`mockups/dashboard-mobile-light.html`](mockups/dashboard-mobile-light.html) · [`mockups/dashboard-mobile-dark.html`](mockups/dashboard-mobile-dark.html) · [`mockups/capture-sheet.html`](mockups/capture-sheet.html) · [`mockups/habits-tab.html`](mockups/habits-tab.html) · [`mockups/nutrition-diary.html`](mockups/nutrition-diary.html) · [`mockups/dashboard-web.html`](mockups/dashboard-web.html). Spines win on conflict.

## Voice and Tone

Microcopy. Brand posture lives in `DESIGN.md.Brand & Style`.

NEXUS is Mel's private system, not a coach. It confirms actions, reports state, and asks only what is necessary.

| Do | Don't |
|---|---|
| "Saved." | "Your note has been saved successfully!" |
| "12-day streak." | "You're on a roll! Keep it up 🔥" |
| "Syncing…" / "Synced." | "Connecting to your second brain…" |
| "Pending sync — 3 entries." | "You're offline. Please reconnect." |
| "Not found. Enter manually?" | "We couldn't find that barcode in our database." |
| "Voice unavailable — audio queued." | "Oops! Can't transcribe right now." |
| Short imperative for actions: "Add meal", "Mark done", "Scan" | Questions as button labels: "Would you like to add?" |

Training microcopy (errors raised by `apps/mobile/src/offline/training-repo.ts`, shown inline under the field):

| Case | Copy |
|---|---|
| `MissingSetMetricError` (checking a set without its main value) | "Indique les reps d'abord." / "Indique la durée d'abord." / "Indique la distance et la durée d'abord." |
| `InvalidTrainingInputError` (out-of-bounds value, empty name…) | "Valeur impossible." (name: "Nom requis (100 caractères max).") |
| `DuplicateExerciseError` | "« Squat » existe déjà." + "Utiliser" (selects the existing one) |
| Exercise renamed "Nom (2)" by a sync conflict | No message; visible in the catalog, renamable/archivable. |

Numbers and dates follow the user's OS locale. No 🎉 emojis in system messages.

## Component Patterns

Behavioral. Visual specs live in `DESIGN.md.Components`.

| Component | Surfaces | Behavioral rules |
|---|---|---|
| Quick Capture FAB | All mobile tabs | Fixed above tab bar. Tap → Capture Sheet (bottom sheet, 90% height). Disappears only during full-screen text edit. |
| Capture Sheet | Mobile FAB | Two modes: **Note** (default) and **Dream** (tab toggle at top). Text area auto-focuses. Voice button on keyboard toolbar. Dismiss: swipe down or tap outside. |
| Metric card | Dashboard | Tap anywhere on card → navigates to the full module surface. No secondary action on the card itself. |
| Progress ring | Dashboard, Nutrition | Rings are read-only visualisations — not interactive. Labels appear in the ring centre (percentage or fraction). |
| Habit row | Habits tab, Dashboard | Tap the check circle → completes. Tap the row body → opens Habit Detail, which carries **Modifier** and **Archiver** buttons (habits are soft-deleted, never hard-deleted). No long-press, no context menu. |
| Entry row — rich detail (Notes, Dreams, People) | Capture Hub, People list | Tap → Entry Detail screen. Detail screen carries **Modifier** (opens the edit form/modal) and **Supprimer** buttons, always visible, never hidden behind a gesture. No swipe, no long-press anywhere. Same underlying pattern as Habit row above (which uses **Archiver** instead of **Supprimer** — see its own row). |
| Entry row — simple (Meal entry, Weight log, Event) | Nutrition diary, Poids tab, Calendar | Tap → opens the edit form directly (no intermediate detail screen). The edit form itself carries a **Supprimer** button. |
| Ingredient row | Ingredient Search | Tap → opens Quantity Sheet (quantity + unit + meal type, then "Add to diary"). |
| Event chip | Dashboard, Calendar | Tap chip → Event Detail sheet (title, time, description, edit / delete inline in the same sheet). |
| Form / modal (any multi-field) | Profile, Person, Event, Habit, Note, Dream, Meal entry, Weight log | Focusing a field auto-scrolls it above the keyboard — never left hidden behind it. Tapping anywhere inside the form outside an active field dismisses the keyboard without closing the form or discarding input. |
| Dashboard widget | Dashboard (mobile) | One of 8 available widgets (Habitudes, Notes, Rêves, Nutrition, Poids, Entraînement, Calendrier, Idea Graph). Long-press any widget → whole Dashboard enters **edit mode** (see below). Outside edit mode, tap behaves exactly like today: opens the relevant module. |
| Dashboard edit mode | Dashboard (mobile) | Entered via long-press on any widget — the one deliberate, scoped exception to the "no long-press" rule (see Interaction Primitives): the press enters a mode, it does not itself trigger a hidden action. Once inside, every action is an explicit control: an **✕ badge** on each widget removes it, drag-and-drop (a continuation of the long-press, not a new hidden gesture) reorders, and a **"+ Ajouter un widget"** row at the end opens the list of currently-removed widgets to bring back. **"Terminé"** button in the header exits. |
| Heatmap | Habit Detail | Read-only. Tapping a cell shows a tooltip: date + "Completed" or "Skipped". |
| Graph Node | Idea Graph | Tap → Entry Detail sheet slides in from bottom. Pan and pinch-to-zoom on the graph canvas. Filter bar at top (type chips). |
| Sync status bar | Mobile (Dashboard header) | Appears only when offline or sync in progress. One line: icon + terse label. Auto-dismisses 3 s after sync completes. Never blocks interaction. |
| Exercise row (collapsible) | Active Session | Header = exercise name + "n/N séries" + ⋯ menu; ✓ once every set is checked. Tap the header toggles it; **several rows may be open at once** (supersets). On entering a session the first unfinished exercise is open, the others closed `[ASSUMPTION]`; nothing opens/closes by itself afterwards. ⋯ menu: **Durée de repos…** (saved on the exercise for next time), **Retirer l'exercice** (confirm dialog). Tap the name → Exercise Progression. |
| Set row | Exercise row | Index, "préc." reference (last real performance of that set rank, from `previousPerformance`), value fields per tracking type — reps + kg · reps + lest/assistance (±kg) · durée · distance (km) + durée (+ D+ optional) — and a check circle reusing the Habit row interaction. Sets arrive **pre-filled** (previous performance, or the "Refaire" template): identical → one tap on the circle; different → tap a field, numeric keyboard. Checking starts the rest timer. Unchecked pre-filled sets stay muted until checked. |
| "+ Série" | Exercise row footer | Appends a set **copying the last set's values**, unchecked (DL-UX-15). |
| Duration field + hold stopwatch | Set row (DURATION, DISTANCE) | Text field "mm:ss" (or "h:mm:ss") with the numeric keyboard, plus a ▶/■ button that runs a stopwatch and writes the elapsed time into the field; the value stays editable. |
| Rest timer | Active Session bottom bar | Countdown + "+15 s" + "Passer"; starts when a set is checked, with the exercise's rest duration (none by default for cardio). Ends with a **short sound that respects silent mode** — no vibration, no visual notification. If the app is backgrounded anyway, a locally scheduled notification plays the sound (silent too when the phone is). Screen kept awake for the whole session, so the in-app sound is the normal path (DL-UX-15). |
| Session stopwatch | Active Session header | Starts at session start, keeps running while the session is unfinished (even if the app is closed), stops on "Terminer"; read-only. Hidden when editing a past session. |
| Exercise picker | "+ Ajouter un exercice" | Bottom sheet: search on top, then **recent exercises**, then the whole catalog A→Z. No match → "Créer « … »" row asking the tracking type inline (Muscu · Poids du corps · Gainage/Durée · Cardio). |
| Finish sheet | "Terminer" | Duration (auto, from the stopwatch), **effort 1–10** and **note** — all optional; "Enregistrer" in one tap (DL-UX-15). |
| Entraînement widget | Dashboard (mobile) | Quick start: **Nouvelle séance** + **Refaire <last session>**; while a session is unfinished it shows **Reprendre** instead (DL-UX-16). Uses `DashboardSummary.workouts` + the local mirror. |
| Barcode Scanner | Ingredient Search | Full-screen camera overlay. "Scan" button in toolbar. If not found: banner "Not found — enter manually?" with a text-search fallback. |

## State Patterns

| State | Surface | Treatment |
|---|---|---|
| Cold open — connected | Dashboard (mobile) | Load widgets from local cache; refresh in background. Stale-while-revalidate. |
| Cold open — offline | Dashboard (mobile) | Load from local cache. Sync status bar shows "Offline — data from last sync." |
| Empty module | Any list (Notes, Dreams, Habits…) | Centred illustration + one-line message + primary CTA. Example: "No notes yet. Tap + to capture your first thought." |
| Loading (data fetch) | Any list | Skeleton rows (same height as real rows) — no spinners. |
| Pending sync | Dashboard header | Sync status bar: amber dot + "Pending sync — N entries." Tapping opens a sync detail sheet (list of pending entries). |
| Syncing | Dashboard header | Sync status bar: animated icon + "Syncing…" |
| Sync complete | Dashboard header | Sync status bar: "Synced." Auto-dismisses after 3 s. |
| Voice queued (offline) | Capture Sheet | Entry saved with state label "Transcription pending." Audio stored locally. Label resolves to transcribed text after sync. |
| Barcode not found | Barcode Scanner | Inline banner (not a blocking modal): "Not found. Enter manually?" with a "Search instead" button. |
| Sync conflict | Sync detail sheet | Last-write-wins applied silently. Conflict logged and visible in sync detail sheet — not surfaced as an alert. |
| Graph offline | Idea Graph (mobile) | Full-screen informational state: "Graph requires a connection to your PC. Connect to your home network to explore." No partial load. |
| Ingredient API offline | Ingredient Search | Banner: "Ingredient database unavailable offline. You can enter nutrition manually." Manual entry always available. |
| Workouts — empty | Entraînement segment | "Aucune séance. Commence ta première." + "Nouvelle séance" CTA. |
| Session unfinished | Workouts list, Dashboard widget | Banner / widget "Séance en cours · Reprendre" with the running duration; opening it resumes the Active Session where it was. |
| No previous performance | Set row | No "préc." reference and empty fields (first time doing this exercise). |
| Offline during a session | Active Session | Nothing special is shown: everything is written locally and syncs later (Sync status bar rules unchanged). |
| Training input refused | Set row, forms | Inline field message under the field (never a blocking modal): see Voice and Tone. |
| Dashboard — edit mode active | Dashboard (mobile) | Widgets show a subtle wobble/lift affordance, ✕ badges, and drag handles. Header CTA switches from the gear icon to "Terminé". Underlying data keeps loading normally — edit mode only affects the layout chrome. |
| Dashboard — all widgets removed | Dashboard (mobile) | Not a dead end: centred message + "Ajouter un widget" CTA, same tone as any other empty-module state. Every module remains reachable via the tab bar regardless. |

## Interaction Primitives

**Mobile:**
- **Tap** to navigate, confirm, check off, or open edit — every entry type behaves the same way (see Component Patterns' Entry row rules). Destructive actions (Supprimer / Archiver) always live behind an explicit, always-visible button plus a confirm dialog — never behind a gesture.
- **Swipe-down** to dismiss bottom sheets and modals.
- **Pinch-to-zoom** on the Idea Graph canvas.
- **Pull-to-refresh** on list surfaces (Notes, Dreams, Habits, Nutrition diary) when connected.
- **Keyboard, any form:** focusing a field auto-scrolls it above the keyboard; tapping inside the form outside the active field dismisses the keyboard without closing the form.
- **Long-press, Dashboard widgets only — the one deliberate exception to the long-press ban below:** enters the whole Dashboard's edit mode (add / remove / reorder widgets). This is categorically different from the banned pattern — it enters a *mode*, it does not itself perform a hidden action. Once inside edit mode, every action (remove, add) is an explicit ✕ badge or button, never a gesture. Nowhere else in the app does long-press do anything.
- **Banned:** carousels, hero entry animations, badge counts on tab icons (sync badge is presence-only), full-screen interstitials, swipe-to-delete, long-press context menus (outside the single Dashboard-edit-mode exception above).

**Web (PC):**
- Keyboard navigation supported on all interactive elements (Tab, Enter, Escape, arrow keys on lists).
- Hover states on rows and cards (background tint, `{colors.surface-overlay}`).
- Click on graph nodes; scroll to pan; scroll + modifier to zoom.
- Sidebar collapse via toggle button (persists in local storage).

**Voice capture:**
- Tap mic → recording starts immediately (no hold required).
- Tap again → stops and submits.
- Recording indicator: animated waveform in the text area, terse label "Recording…"
- If offline (mobile): "Voice unavailable — audio queued." Entry saved as "Transcription pending."

## Accessibility Floor

Behavioral. Visual contrast lives in `DESIGN.md`.

- **Tap targets:** ≥ 44pt (iOS) / 48dp (Android) on all interactive elements. Check circles on Habit rows are 40×40 — within tolerance at 44pt with touch hitbox expansion.
- **Screen readers:** every interactive element carries an accessible label with role + state. Habit check circle: `"Morning run, unchecked, 12-day streak"`. Sync badge: `"3 entries pending sync"`.
- **Dynamic type:** all type scales with OS font size setting. No content truncates at any system size; metric cards reflow to a stacked layout at the two largest accessibility sizes.
- **Reduce Motion:** skip FAB entrance animation; skip check-circle fill animation (show final state immediately); skip graph node animations.
- **Focus traversal:** follows reading order on every surface. Bottom sheets trap focus until dismissed.
- **Colour is never the sole signal:** category dots always paired with a text label or icon; sync badge supplemented by the sync status bar text.

## Responsive & Platform

### Web breakpoints

| Breakpoint | Layout |
|---|---|
| < 768px | Single-column; sidebar collapses to icon rail; not the primary surface (mobile app is) |
| 768px–1100px | Sidebar icon rail + main content |
| ≥ 1100px | Full sidebar (240px) + main content (max 860px) + optional right panel for detail views |

Dashboard at ≥ 1100px: 2-column card grid (habit + nutrition left, calendar + streaks right), Idea Graph section full-width below.

### iOS vs Android delta

| Concern | iOS | Android |
|---|---|---|
| Navigation back | Swipe-from-left-edge (system gesture) | Back button (system) + swipe |
| Bottom sheet | Native `UISheetPresentationController` feel (detents) | Material BottomSheet |
| Tab bar | `UITabBar` (opaque, system blur) | Material `NavigationBar` |
| Typography | SF Pro (system) | Roboto (system) |
| Haptics | Taptic Engine on check-off and sync-complete | Vibration on check-off |
| Widgets | Expo Widgets / WidgetKit | Expo Widgets / Glance |

Both platforms: status bar style follows surface (dark status bar on light mode, light on dark). No custom status bar colour.

## Key Flows

### Flow 1 — Mel checks his day and marks habits done (UJ-4)

1. Mel opens the app on his phone. Dashboard loads from cache.
2. Sync status bar shows "Synced." briefly, then disappears.
3. He sees: 3 habits pending (green dots, unchecked), today's 2 calendar events, nutrition at 1 200 / 2 000 kcal, streak "Day 14".
4. He taps the check circle on "Morning run". Circle fills green. Streak updates to "Day 15" in place.
5. He taps the second habit. Same animation.
6. **Climax:** Dashboard now shows "2 / 3 habits done." The third habit row is still visible — no gamification banner, no confetti. The data updated; the system is satisfied.

### Flow 2 — Mel logs a meal while out (UJ-2, offline)

1. Mel is in a supermarket, PC unreachable. Sync status bar shows "Offline."
2. He taps the Santé tab → Nutrition diary for today.
3. He taps "Add meal" → Ingredient Search opens full-screen.
4. He taps the barcode icon → camera overlay opens.
5. He scans a product. The ingredient API is unreachable offline — banner: "Ingredient database unavailable offline. Enter manually?"
6. He enters the name, 250 kcal, and taps "Add to Lunch".
7. Entry saved locally. Diary updates: 1 450 / 2 000 kcal.
8. Sync badge dot appears on the Dashboard tab icon.
9. **Climax:** Back home, he opens the app on the same WiFi as his PC. Sync status bar shows "Syncing…" then "Synced." Dot disappears. The meal entry is now on the PC.

*Alternative (connected):* barcode resolves immediately; Ingredient row shows with name, 250 kcal, macros; one tap adds to diary.

### Flow 3 — Mel records a dream on waking (UJ-3)

1. Mel wakes up. Opens the Dream widget on his phone home screen.
2. Taps "New dream" — Dream Entry screen opens full-screen.
3. He taps the mic button and narrates (30 seconds). "Recording…" waveform pulses.
4. He taps stop. "Voice unavailable — audio queued." (He's on airplane mode.)
5. Entry created with title blank, narrative "Transcription pending." He adds a title manually: "The falling bridge."
6. He selects emotions: "Fear", "Curiosity" (from preset list).
7. Taps save. Entry saved locally.
8. **Climax:** Later, when sync runs, the audio transcribes and the narrative field updates in-place. He opens the dream and reads the transcribed text.

### Flow 4 — Mel explores the Idea Graph (UJ-5)

1. Mel opens the Dashboard on the web app. Bottom section: Idea Graph preview (last 50 nodes, read-only thumbnail).
2. He clicks "Explore graph" — full-screen graph view opens.
3. Filter bar at top: all types selected. He taps "Notes only" chip — non-note nodes dim.
4. He pans to a cluster from last week. One node has 4 edges.
5. He clicks it. Entry Detail slides in from the right: a Note about "distributed systems".
6. He sees it connected to a Dream about "tangled cables" and two other Notes about complexity.
7. **Climax:** The system surfaced a connection he didn't make consciously. He clicks the Dream node to read it.

### Flow 5 — Mel logs a gym session offline (FR-13, FR-30, FR-31)

1. At the gym, no connection to the PC. Sync status bar shows "Offline."
2. Santé tab → Entraînement segment → "+ Nouvelle séance" → **Refaire…** → last Monday's "Push".
3. Active Session opens as "Push" (Refaire keeps the source session's name; only an empty session gets the automatic "Séance du 29 sept."), stopwatch running, screen kept awake. The exercises of last Monday are listed; bench press is open, its sets pre-filled with last time's values and a "préc." reference.
4. First set: 8 × 80 again — he taps the check circle. The rest timer bar starts at 2:00.
5. He opens "Dips" as well (superset): the two rows stay open side by side in the list.
6. Rest over — a short sound (the phone isn't in silent mode). Next bench set: only 7 reps — he taps the reps field, types 7, checks it.
7. "+ Série" on dips copies the last set (10 reps +10 kg); he checks it.
8. He taps "Terminer": duration 1 h 04 filled in, he sets effort 8/10, "Enregistrer".
9. **Climax:** back home on WiFi, it syncs silently. On the PC dashboard "Séance du jour" shows it, and the bench press progression curve has a new point.
