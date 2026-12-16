---
name: NEXUS
status: final
sources:
  - planning-artifacts/prds/prd-NEXUS-2026-06-18/prd.md
  - planning-artifacts/epics.md
  - planning-artifacts/roadmap-future-features.md
  - planning-artifacts/second-brain-landscape-comparison-2026-07-23.md
  - implementation-artifacts/session-handoff.md
  - planning-artifacts/ux-designs/ux-NEXUS-2026-09-24/DESIGN.md
created: 2026-09-24
updated: 2026-09-24
---

# NEXUS — Experience Spine (redesign v2)

> **The spines win over any mockup on conflict.** Every surface without a mockup is built from this spine alone (DL-V2-22).
>
> Distilled from `.decision-log.md` (DL-V2-1 … DL-V2-29). The approved key screens are in [`mockups/key-screens-1.html`](mockups/key-screens-1.html): Accueil (dark + light), Menu, Santé → Nutrition, Sport → Séances, Esprit → Notes (DL-V2-22). The navigation study is [`mockups/nav-directions-1.html`](mockups/nav-directions-1.html) and the Accueil study is [`mockups/home-directions-1.html`](mockups/home-directions-1.html). The mocks predate DL-V2-23 … DL-V2-29: their emoji, "● synchro" text and impersonal copy are superseded.
>
> This spine owns how NEXUS **works**. How it **looks** (every color, type size, radius and component visual) is in [`DESIGN.md`](DESIGN.md); tokens are cited here as `{path.to.token}`.
>
> **Validation:** no Reviewer Gate was run; Mel froze the spines after the editorial pass (DL-V2-28).

## Foundation

- **Form factor:** Android phone first, effectively exclusively (DL-V2-3). Built with Expo / React Native (the existing `apps/mobile`).
- **Web:** secondary, and parity is **deferred: mobile first** (DL-V2-27, DL-V2-3). When built, web mirrors the same information architecture as a left sidebar (Accueil · Santé · Sport · Esprit + Organisation / Compte) [ASSUMPTION, DL-V2-18].
- **UI system:** none named. Inherit Android platform conventions (system back, bottom sheets, system font, font scale, TalkBack).
- **Modes:** dark by default, light available, or follow the phone (DL-V2-9, DL-V2-21).
- **Language:** French only, **tutoiement** throughout (DL-V2-23). **No notifications** (PRD non-goal).
- **Posture:** minimal, with progressive disclosure: "les infos nécessaires lorsque menu ouvert" (DL-V2-8).

## Information Architecture

### Shell

The bottom bar is always visible on space roots: **Accueil · Santé · Sport · Esprit · Menu** (DL-V2-13). There is no "+" button, neither floating nor central (DL-V2-13). Each space opens on its first sub-tab. Sub-tabs are a segmented control at the top of the space (DL-V2-18). Every space header carries the sync dot (DL-V2-24).

| Tab | Sub-tabs (segmented control) | Purpose |
|---|---|---|
| **Accueil** | — | The global overview, read without searching (DL-V2-6, DL-V2-16) |
| **Santé** | **Nutrition · Poids** | Meals, recipes and targets · weigh-ins, estimated weight, watch data (DL-V2-18) |
| **Sport** | **Séances · Progression** | Start / redo / review workouts · progression charts + exercise catalog (DL-V2-18) |
| **Esprit** | **Notes · Rêves · Graphe · Recherche** (+ **Chat** later) | Capture and find thoughts (DL-V2-18, DL-V2-19) |
| **Menu** | — | Grid of every destination + "Aller à… ou rechercher" (DL-V2-13) |

### Accueil: order is fixed (DL-V2-6, DL-V2-16, DL-V2-20)

1. Header: date, "Aujourd'hui", sync dot.
2. Calendar card: week strip + today's key event + the week's highlights.
3. Calories tile (2 cols): ring (remaining kcal) + macro gauges.
4. Poids tile · Séances tile (1 col each).
5. Montre tile (2 cols): steps, last night's sleep, active kcal.

Not on Accueil for now: habits, streaks, recent notes, habit check-in, idea graph, people (DL-V2-6, DL-V2-20). This is recorded as a PRD amendment (see below). Room is kept for more small secondary tiles (DL-V2-16).

### Menu grid (DL-V2-13 as refined by DL-V2-18; matches key-screens-1)

"Aller à… ou rechercher" sits on top, then:

| Group | Tiles |
|---|---|
| SANTÉ | Nutrition · Poids |
| SPORT | Séances · Progression |
| ESPRIT | Notes · Rêves · Graphe · Recherche |
| ORGANISATION | Calendrier · Habitudes · Personnes |
| COMPTE | Profil · Réglages |

This grid supersedes the earlier one in nav-directions-1, which had Recettes, Montre and Exercices as their own tiles. Recipes now live in Nutrition, watch data in Poids and the exercise catalog in Progression (DL-V2-18). The group order is Mel's accepted proposal and remains editable (DL-V2-13). Tiles use outline icons with no per-module color (DL-V2-25, DL-V2-27).

### Surface inventory: every current capability, mapped

No capability is dropped (DL-V2-5, redesign TODO). "Today" means the current mobile shell (4 tabs: Dashboard · Capture · Santé · Habitudes).

| Capability | Today | New place | Reached from |
|---|---|---|---|
| Global overview (dashboard) | Tab Dashboard | **Accueil** | Bottom bar |
| Calories / macros summary vs targets (FR-14), incl. exercise-adjusted goals | Dashboard + Santé → Nutrition | Accueil Calories tile (summary) · **Santé → Nutrition** (full) | Tab; Accueil tile |
| Meal log, add to a specific meal (FR-12) | Santé → Nutrition | **Santé → Nutrition**, per-meal "+" and "Ajouter un repas" | Nutrition; Accueil Calories tile ("+ repas") (DL-V2-15) |
| Ingredient search (CIQUAL) (FR-10) | Stack screen | Add-meal flow from Nutrition | Meal "+", "Ajouter un repas" |
| Barcode scan (FR-11) | Stack screen | Inside the add-meal flow | Ingredient search |
| Quantity / ingredient-picker / recipe-portions sheets | Sheets | Unchanged, inside Nutrition flows | Add-meal / recipe flows |
| Recipes (list, edit) | Stack screens | **Santé → Nutrition**: "Recettes" button + "MES RECETTES" section (DL-V2-18) | Nutrition |
| Daily nutrition targets (sheet) | Nutrition | **Santé → Nutrition**: "Modifier les objectifs" on the summary (DL-V2-29) | Nutrition |
| Weigh-ins, estimated weight | Santé → Poids; estimated weight also on Dashboard | **Santé → Poids**; summary on the Accueil Poids tile | Tab; Accueil tile |
| Watch data (Health Connect: expenditure, steps, sleep, HR) | Stack screen "Health data" | **Inside Santé → Poids**, no own tab (DL-V2-18); summary on the Accueil Montre tile (DL-V2-20) | Poids; Accueil Montre tile |
| Health Connect connection / permissions | Settings | **Menu → Compte → Réglages** | Menu |
| Start / redo a workout | Santé → Entraînement; Dashboard quick start | **Sport → Séances**: "Démarrer une séance", "Refaire" on each past session | Tab; Accueil Séances tile (DL-V2-15) |
| Workout session (set by set, rest, FR-13/FR-30) | Stack screen | Full-screen session from Sport [ASSUMPTION: bottom bar hidden during a session] | Démarrer / Refaire |
| Workout sheets: start, exercise picker, exercise menu, transition rest, workout times, finish | Sheets | Unchanged, inside the session | Session |
| Workout history | Santé → Entraînement | **Sport → Séances** ("CETTE SEMAINE · n SÉANCES" list) | Sport |
| Exercise progression (FR-31) | Stack screen, 3 entry points | **Sport → Progression** → exercise detail (one home) | Sport; exercise menu inside a session [ASSUMPTION] |
| Exercise catalog | Web only | **Sport → Progression**, brought to mobile (DL-V2-18) | Progression |
| Session-progress chart (up to 5 routines, series 1–5) | — (new) | Accueil Séances tile + Sport "Volume par séance" card (DL-V2-16, DL-V2-17, DL-V2-27) | Accueil; Sport |
| Notes: list, detail, new, voice (FR-1, FR-2) | Tab Capture + note detail | **Esprit → Notes** (compose field with mic) | Tab; widget |
| Dreams: list, detail, new (FR-5, FR-6) | Capture + stack screens | **Esprit → Rêves** | Tab; widget |
| Idea graph + entry sheet (FR-20) | Stack screen | **Esprit → Graphe** | Esprit; Menu |
| Search | Stack screen (header icon) | **Esprit → Recherche**; also Menu "Aller à… ou rechercher" and the search icon in Esprit's header | Esprit; Menu |
| Chat with notes (RAG) | Placeholder screen (header icon) | Hidden until built; then a sub-tab of **Esprit** (DL-V2-19) | Esprit (future) |
| Calendar (FR-15, FR-16) | Stack screen | **Menu → Organisation → Calendrier**; week view on Accueil | Menu; Accueil calendar card (DL-V2-15) |
| Habits, habit detail, check-in, streaks (FR-7–9) | Tab Habitudes | **Menu → Organisation → Habitudes** (off Accueil for now; PRD amended, DL-V2-6) | Menu |
| People: list, detail, new (FR-28), @mentions (FR-29) | Stack screens | **Menu → Organisation → Personnes**; an @mention in a note opens the person | Menu; notes |
| Profile (personal info, weight goal, links) | Header icon | **Menu → Compte → Profil**; also the target of every "Complète ton profil" prompt | Menu; missing-profile prompts |
| Settings | Header icon | **Menu → Compte → Réglages**: **Apparence** (Sombre / Clair / Comme le téléphone, DL-V2-21), **Health Connect**, **Adresse du serveur NEXUS**, and the account items currently there | Menu |
| Home-screen widgets: quick capture (note / dream, FR-4) and calendar (new event, FR-18) + their modals | Android widgets | Same behavior, restyled with DESIGN.md tokens. The primary quick-capture path (DL-V2-14) | Android home screen |
| Sync status (FR-25–27) | Banners | **Sync dot in the header of every space** (DL-V2-24) | Always visible |
| Login / 2FA | Auth stack | Unchanged, outside the shell | App start when signed out |
| Dashboard header icons (search, chat, profile, settings) | Dashboard header | **Removed**: all reached via Menu / Esprit | — |

## Voice and Tone

This section covers microcopy only; brand posture lives in `DESIGN.md` → Brand & Style. Copy is French, short and factual: labels, not sentences (DL-V2-8). **Address form: tutoiement everywhere** (DL-V2-23). A sentence that addresses Mel uses "tu" / "ton" / "ta" / "tes" and the tu imperative ("Complète ton profil", "Ajoute une pesée"), never "vous". Button labels keep the infinitive already used in the app ("Ajouter un repas", "Réessayer"); most labels need no pronoun at all.

| Do | Don't |
|---|---|
| "Aujourd'hui", "Mercredi 24 septembre" | "Bonjour Mel ! Voici ta journée 🎉" |
| "1 070 restantes", "250 kcal en trop" | "Il vous reste 1 070 calories à consommer aujourd'hui" |
| "+ repas", "Ajouter un repas", "Recettes" | "Cliquez ici pour ajouter" |
| "Démarrer une séance", "Refaire" | "Lancer une nouvelle session d'entraînement" |
| "CETTE SEMAINE · 2 SÉANCES", "Volume par séance" | Titles with punctuation or exclamation marks |
| "70,0 kg · estimé aujourd'hui", "−1,5", "↗ 11 %" | "78.9kg", "-1.5", "+11%" |
| "Nouvelle note…", "Aller à… ou rechercher" | "Tapez votre note ici" |
| "Complète ton profil : il manque ta taille. Touche pour l'ouvrir." | "Veuillez compléter votre profil" |
| "Ajoute une pesée pour démarrer l'estimation." | "Aucune donnée disponible" |
| Sync dot, spoken as "Synchronisé" / "Synchronisation…" / "Hors ligne" | "Synchronisation réussie avec le serveur" banners |
| Errors: "Impossible de charger …" + "Réessayer" (existing pattern) | Raw error codes, "Network error" |

Rules: a middle dot "·" separates facts on one line. French number formatting everywhere: narrow-space thousands, decimal comma, true minus "−", "7 h 12", "1 h 04". Weekdays are abbreviated in meta ("lun. 22", "ven."). Existing app strings in "vous" (e.g. "Ajoutez une deuxième pesée…") are rewritten in "tu" when their screen is redesigned.

## Component Patterns

Behavioral only; visual specs are in `DESIGN.md` → Components.

| Component | Where | Behavior |
|---|---|---|
| **Bottom bar** | All space roots | Tap switches space and lands on that space's last-used sub-tab [ASSUMPTION] (the first sub-tab on first visit). Tapping the active tab returns to its root. |
| **Segmented control (sub-tabs)** | Top of Santé, Sport, Esprit | Tap switches the sub-tab in place. Exactly one is active, and the space title stays. No swipe between sub-tabs (see Implementation notes). |
| **Sync indicator** | Header of **every** space: Accueil, Santé, Sport, Esprit, Menu, and pushed screens that have a header (DL-V2-24) | Ambient and non-blocking; updates in place without moving the layout. Three states (synced · in progress · offline), see State Patterns. Satisfies FR-27: visible without leaving the current screen. |
| **Tile (card as shortcut)** | Accueil | The whole tile is one tap target leading to the matching place (DL-V2-15): Calories → add-meal flow; Poids → Santé → Poids; Séances → Sport; Montre → Santé → Poids (watch section) [ASSUMPTION for Montre]; calendar card → Calendrier. Tiles are read-only, with no inline editing. |
| **Measure pill "Vol · Force · %"** | Séances tile | Tapping the pill selects the measure **without** leaving Accueil. Tapping elsewhere on the tile opens Sport (DL-V2-17, validated DL-V2-22). Vol = kg × reps (default on first launch); Force = estimated average 1RM; % = change since the first session. **The choice is remembered between launches** (DL-V2-27). The Sport chart uses the same measure [ASSUMPTION]. |
| **Calorie ring + macro gauges** | Accueil Calories tile, Nutrition summary | The ring shows the consumed share of the daily goal; the centre shows the remaining kcal. Gauges show grams eaten / goal per macro. Goals include the exercise adjustment already shipped (1449caf). On Accueil, tapping the tile adds a meal (DL-V2-15). Nutrition keeps the "Objectif − Aliments + Exercice" breakdown shipped in 7db6318, and "Modifier les objectifs" on its summary opens the targets sheet (DL-V2-29). Over goal: see State Patterns. |
| **Weight delta** | Poids tile, Santé → Poids | Green when the change moves toward the Profil weight goal; neutral otherwise, including when no goal is set (DL-V2-27; tokens in `{components.weight-delta}`). Always signed ("−1,5", "+0,4"). |
| **Per-meal "+"** | Santé → Nutrition meal rows | Opens the add-meal flow pre-targeted at that meal (Petit-déjeuner · Déjeuner · Dîner · Collation). "Ajouter un repas" opens the same flow with the meal chosen inside it [ASSUMPTION: preselected by time of day]. |
| **Menu grid** | Menu | Tap a tile to go to that destination (space + sub-tab, or an Organisation / Compte screen). "Aller à… ou rechercher": typing filters destinations; submitting searches content in Esprit → Recherche [ASSUMPTION]. |
| **Session row + "Refaire"** | Sport → Séances | Tapping the row opens the session detail. "Refaire" starts a new session pre-filled from that one. |
| **Compose field** | Esprit → Notes | Tap opens the note editor; the mic icon records a voice note (transcribed, FR-2). |
| **Bottom sheet** | Pickers and short forms | Opens over a scrim. System back or a tap on the scrim closes it. One sheet at a time. |
| **Missing-data prompt** | Calories, Poids, Montre, Séances | A tappable line inside the tile/card that routes to the place that fixes it (see State Patterns). It never dead-ends. |
| **Home-screen widgets** | Android launcher | Note / dream / event entry without opening the app. Entries are saved offline and synced later (FR-4). |

## State Patterns

| State | Surface | Treatment |
|---|---|---|
| Cold load | Accueil | Each tile loads independently; one failing tile never blocks the others. Placeholder: skeleton tile shape [ASSUMPTION]; the existing "Chargement…" text is acceptable. |
| Load error | Any list / tile | "Impossible de charger …" + "Réessayer" (existing pattern). |
| **Synced** | Every space header | Green dot `{colors.ok}`; TalkBack "Synchronisé" (DL-V2-24). |
| **Sync in progress** | Every space header | Orange dot `{colors.accent}`; TalkBack "Synchronisation…" (DL-V2-24). |
| **Offline** | Every space header | Grey dot `{colors.text-muted}`; TalkBack "Hors ligne" (DL-V2-24). Writes are never blocked offline: entries are queued and the dot turns orange, then green, when the connection returns (FR-25–27). |
| Empty — meal | Nutrition | The meal row shows "—" and its "+" (key-screens-1). |
| Empty — day with no event | Calendar card | Existing copy "Aucun événement aujourd'hui." [ASSUMPTION: kept]. |
| Empty — no workouts yet | Séances tile / Sport | The existing prompt (DL-V2-27): "Aucune séance. Commence ta première." Tapping it opens Sport → Séances, where "Démarrer une séance" is the first action. |
| Empty — no watch data | Montre tile | The existing Health Connect copy (DL-V2-27): "Rien reçu pour le moment." If Health Connect is not connected, the tile opens Menu → Compte → Réglages → Health Connect [ASSUMPTION]. |
| **Missing profile** | Calories, Poids (targets and estimated weight need profile data) | The existing prompt (DL-V2-27): **"Complète ton profil : il manque … Touche pour l'ouvrir."** (the missing fields are listed, e.g. "ta taille") It routes to Menu → Compte → Profil and never dead-ends. |
| **No weigh-in** | Poids tile, Santé → Poids | The existing prompt (DL-V2-27): **"Ajoute une pesée pour démarrer l'estimation."** It routes to Santé → Poids (add weigh-in). |
| **Over goal (calories)** | Calories tile, Nutrition | The current behavior, kept (DL-V2-27): alert color (`{colors.alert}`), and the centre reads the excess over **"kcal en trop"** instead of "restantes". TalkBack: "Dépassement 250 kilocalories". |
| Over goal (macro) | Macro gauges | Alert color; the meta reads "+12 g" instead of the remaining grams (current behavior). |
| Light / dark | All | Follows Réglages → Apparence; dark by default (DL-V2-21). |

## Interaction Primitives

- **Tap** is the primary gesture: tabs, sub-tabs, tiles, rows, "+".
- **System back** closes the top sheet, then pops the stack, then returns to the space root [ASSUMPTION: Android default].
- **Bottom sheets** hold every picker and short form; the existing 12 sheets keep their role.
- **Voice** goes through the mic icon on the compose field and through the widget.
- **Banned:** a floating or central "+" (DL-V2-13); dashboard header icon clusters; notifications (PRD); duplicate entry points to the same destination (redesign TODO); emoji as icons (DL-V2-27).
- Motion for the "climax" updates (ring shrinking, chart rising) is not specified. If added, it respects the system "remove animations" setting.

## Accessibility Floor

Behavioral; contrast values live in `DESIGN.md` → Colors.

- **Touch targets ≥ 48 dp** (concern scan). Small visuals keep a 48 dp hit area: the per-meal "+" (22 px visual), measure-pill options, week-strip days. Event dots and the sync dot are not separate targets unless the sync dot gets a tap behavior (see Implementation notes).
- **Contrast:** text ≥ 4.5:1 and non-text ≥ 3:1 in both modes, with one accepted exception (orange graphic on white, DL-V2-27). Measured pairs and placement rules: DESIGN.md → Colors.
- **Text size:** 12 sp minimum, 11 sp for secondary captions (DL-V2-29).
- **Color never alone:** deltas carry a sign/arrow ("−1,5", "↗ 11 %"). Chart series carry a legend with names. The over-goal state changes the label ("kcal en trop"), not only the color. The sync dot has a spoken label.
- **TalkBack labels** for graphic elements:
  - ring: "1 070 kcal restantes sur 2 520" (or "Dépassement 250 kilocalories");
  - gauge: "Protéines 82 sur 173 grammes";
  - Séances tile: "Séances, volume, en hausse de 11 %";
  - pill: the selected state is announced;
  - sync dot: "Synchronisé" / "Synchronisation…" / "Hors ligne";
  - bottom-bar items: name + "sélectionné".
- **Font scale** is honored (system font, DL-V2-26). Tiles grow in height rather than truncating figures.
- **Dark and light** both meet the floor; no information exists in one mode only.

## Key Flows

Named from Mel's words (DL-V2-4). They map to PRD UJ-2 (meal), UJ-3 (dream via widget) and UJ-4 (day overview, as amended below).

### J1 — Mel at the gym

1. Mel opens NEXUS and lands on Accueil.
2. Taps **Sport** in the bottom bar and lands on Séances.
3. Taps **Refaire** on "Push" (or "Démarrer une séance").
4. The session opens full screen, pre-filled. He logs sets, and the rest sheet counts down between them.
5. Taps **Terminer**, which opens the finish sheet, and confirms.
6. Back on Accueil.
7. **Climax:** the Séances tile has risen. The Push line climbs in orange and the figure updates, in the measure he last chose (volume by default).

Failure: a gym without network. The session saves locally and syncs later; the header dot is grey (offline), then orange, then green once synced (FR-25, FR-27).

### J2 — Mel at lunch

1. On Accueil, taps the **Calories** tile ("+ repas").
2. The add-meal flow opens on **Déjeuner**.
3. Searches CIQUAL ("riz"), picks a recipe or scans a barcode.
4. Sets the quantity in the quantity sheet and adds it.
5. Returns to Accueil / Nutrition.
6. **Climax:** the ring's "restantes" drops and the macro gauges fill. If he goes past his goal, the ring turns alert red with "kcal en trop".

Failure: no result, so he uses a barcode scan or a recipe. Offline, the entry is queued (UJ-2).

### J3 — Mel's glance

1. Opens the app.
2. Accueil shows today's event and the week, remaining kcal, weight, workouts and watch data.
3. **Climax:** everything is read without a single tap or a hunt through scrolling, "sans chercher" (DL-V2-6).

Failure: one source is unavailable, so that tile shows its error and the others stay live. Missing profile data or weigh-ins show their prompt inside the tile.

### J4 — Mel has an idea

1. From the Android home screen, taps the **capture widget**.
2. Dictates the note. It is saved (offline if needed) without opening the app (FR-4, DL-V2-14).
3. Later, opens NEXUS → **Esprit** → Notes.
4. **Climax:** the note is at the top of the list, transcribed, with its meta ("aujourd'hui 11:02 · note vocale").

Variant (in app): Esprit → "Nouvelle note…" / mic. Failure: while transcription is pending, the note shows "Transcription en attente…" (existing copy).

## Inspiration & Anti-patterns

- **Lifted from MyFitnessPal:** the calorie ring with remaining kcal, macro gauges, and meals by Petit-déjeuner / Déjeuner / Dîner / Collation, each with a "+". Mel is used to this look (DL-V2-7).
- **Lifted from Mi Fitness:** the graphs, and the soft rounded tile grid of the Accueil (DL-V2-7, DL-V2-16).
- **Lifted from Strava:** graphs and the black + orange palette (DL-V2-7).
- **Rejected, Strava as a whole:** the app overall did not convince Mel; take its colors and charts only (DL-V2-7).
- **Rejected, the current NEXUS shell:** four tabs with everything else "en vrac" in header icons and stacks (DL-V2-5); Santé as three apps behind one tab; Dashboard ↔ Santé duplicates; three entry points to exercise progression (sources digest).
- **Rejected, the per-module rainbow** (`cat*` colors) of the current app (DL-V2-25).
- **Rejected, a "+" button**, floating or central (DL-V2-13).
- **Rejected, the previous UX workspace as a source** (DL-V2-2).

## Responsive & Platform

- **Android phone** is the design target: one column, fixed bottom bar, system font (Roboto).
- **Web parity is deferred: mobile first** (DL-V2-27, DL-V2-3). The current asymmetries stay for now: profile, weight page and watch data remain mobile-only, and the exercise catalog comes to mobile. When web is redesigned, it mirrors the IA in a left sidebar with the same tokens [ASSUMPTION, DL-V2-18].
- **Android home-screen widgets** keep their role as the quick-capture and calendar-entry path (DL-V2-14).
- iOS is not a target of this redesign (DL-V2-3).

## Decisions that amend the PRD

To be recorded in the redesign correct-course.

| PRD item | Amendment | Decision |
|---|---|---|
| **FR-22** "A prominent Quick Capture button is accessible from the Dashboard without scrolling" | Relaxed: no permanent capture button. Quick capture = the Android home-screen widget (FR-4) + Esprit in-app. | DL-V2-14 (Mel), following DL-V2-13 |
| **FR-21** Dashboard shows pending habits, active streaks and latest notes | Amended: Accueil shows calendar, calories, weight, workouts and watch data only. Habits, streaks and recent notes are **off Accueil for now**, reached through Menu → Organisation → Habitudes and Esprit → Notes. FR-21's resilience clause (each tile loads independently) is kept. | DL-V2-27 (Mel), applying DL-V2-6 / DL-V2-20 |
| **FR-8** Habit check-in from the Dashboard | Amended: habit check-in happens in Menu → Organisation → Habitudes, **not on Accueil for now**. | DL-V2-27 (Mel), applying DL-V2-6 |
| **UJ-4** Day overview includes habits, streaks and recent notes | Amended to match Accueil: today's event and week, remaining kcal, weight, workouts, watch data (journey J3). | DL-V2-27 (Mel), applying DL-V2-6 |
| **FR-27** Sync status visible without leaving the current screen | Satisfied, not amended: a sync dot in the header of every space. | DL-V2-24 (Mel) |

## Open questions

None — resolved in DL-V2-23 … DL-V2-27, and the last two (minimum text size, Nutrition targets) in DL-V2-29.

## Implementation notes

Small details to settle at build time; none needs a design decision from Mel.

- **Icon library:** pick one outline set that covers every destination (DL-V2-27 fixes the style, not the library).
- **Sync dot tap:** no tap behavior by default. If one is added (e.g. showing the pending count), the dot gets a 48 dp hit area.
- **Sync dot size:** 8 px is an assumption; adjust to the chosen header height.
- **Routines beyond five:** the Séances tile shows at most five routines (series 1–5). Which five (most recent or most frequent) is an implementation choice.
- **Measure pill storage:** persist locally per device (DL-V2-27 says "remembered between launches", not "synced").
- **Sub-tab swipe:** off by default. Motion for the climax updates is optional and respects "remove animations".
