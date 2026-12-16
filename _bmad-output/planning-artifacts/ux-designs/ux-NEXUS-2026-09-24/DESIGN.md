---
name: NEXUS
status: final
sources:
  - planning-artifacts/prds/prd-NEXUS-2026-06-18/prd.md
  - planning-artifacts/epics.md
  - planning-artifacts/roadmap-future-features.md
  - planning-artifacts/second-brain-landscape-comparison-2026-07-23.md
  - implementation-artifacts/session-handoff.md
created: 2026-09-24
updated: 2026-09-24
description: Self-hosted personal second brain (health, sport, mind, organisation). Android phone first, dark by default, black + ember orange, minimal and sporty.
colors:
  # Dark mode — default (DL-V2-9, DL-V2-12, DL-V2-27)
  bg: '#15181D'
  surface: '#1C2027'
  surface-raised: '#262B33'
  line: '#2F3540'
  text: '#F3EDE4'
  text-muted: '#A89F94'
  accent: '#FF6B1A'
  on-accent: '#121316'
  accent-text: '#FF6B1A'
  series-1: '#FF6B1A'
  series-2: '#F5C04A'
  series-3: '#A89F94'
  series-4: '#6FA8DC'
  series-5: '#C98BDB'
  ok: '#6BBF7A'
  alert: '#F26D70'
  scrim: '#00000099'
  # Light mode (DL-V2-12 "Warm Minimal"; same accent in both modes; DL-V2-27 fixes)
  bg-light: '#FAF7F2'
  surface-light: '#FFFFFF'
  surface-raised-light: '#F1ECE4'
  line-light: '#E6DFD5'
  text-light: '#1C1917'
  text-muted-light: '#736A60'
  accent-light: '#FF6B1A'
  on-accent-light: '#121316'
  accent-text-light: '#B8440A'
  series-1-light: '#FF6B1A'
  series-2-light: '#C7841C'
  series-3-light: '#8C8378'
  series-4-light: '#3A78B5'
  series-5-light: '#9A5AB0'
  ok-light: '#348144'
  alert-light: '#C93F43'
  scrim-light: '#00000099'
typography:
  # Family decided (DL-V2-26): system font, no bundled font.
  # Floor decided (DL-V2-29): 12 sp for all text, 11 sp only for secondary captions; the mocks' 9–10 px were display reductions.
  # [ASSUMPTION — from key-screens-1] other sizes/weights lifted from key_screens.py + render_theme.py (1 px = 1 sp on device).
  family:
    fontFamily: 'System font — Roboto on Android (DL-V2-26); platform system sans on web. No loaded/bundled font.'
  screen-title:
    fontSize: 22px
    fontWeight: 700
  date-label:
    fontSize: 12px
    fontWeight: 400
  metric:
    fontSize: 20px
    fontWeight: 800
  metric-small:
    fontSize: 16px
    fontWeight: 700
  ring-value:
    fontSize: 15px
    fontWeight: 800
    note: 'Ring diameter / 6 (92 px ring on Accueil → 15 px; 80 px ring on Nutrition → 13 px)'
  body:
    fontSize: 13px
    fontWeight: 400
  body-strong:
    fontSize: 13px
    fontWeight: 600
  input:
    fontSize: 14px
    fontWeight: 400
  button:
    fontSize: 13px
    fontWeight: 600
  button-large:
    fontSize: 15px
    fontWeight: 600
  segment:
    fontSize: 12px
    fontWeight: 400
  segment-active:
    fontSize: 12px
    fontWeight: 700
  tile-label:
    fontSize: 12px
    fontWeight: 400
  caption:
    fontSize: 11px
    fontWeight: 400
    note: 'Secondary captions only (meta lines, legends) — the one size allowed below 12 (DL-V2-29)'
  group-title:
    fontSize: 12px
    fontWeight: 600
    letterSpacing: 0.5px
    note: 'UPPERCASE'
  nav-label:
    fontSize: 12px
    fontWeight: 400
  menu-tile-label:
    fontSize: 12px
    fontWeight: 400
  pill:
    fontSize: 12px
    fontWeight: 400
rounded:
  # [ASSUMPTION — from key-screens-1]
  pill: 8px
  segment: 9px
  control: 12px
  menu-tile: 14px
  field: 14px
  card: 16px
  tile: 20px
  sheet: 20px
  full: 9999px
spacing:
  # [ASSUMPTION — from key-screens-1]
  '1': 3px
  '2': 4px
  '3': 6px
  '4': 8px
  '5': 10px
  '6': 12px
  '7': 14px
  screen-margin: 14px
  block-gap: 9px
  tile-gap: 8px
  tile-padding: 10px
  card-padding: 12px
  bottom-bar-height: 64px
  touch-target-min: 48px
components:
  bottom-bar:
    backgroundColor: '{colors.surface}'
    borderTopColor: '{colors.line}'
    height: '{spacing.bottom-bar-height}'
    itemColor: '{colors.text-muted}'
    itemActiveColor: '{colors.accent-text}'
    labelTypography: '{typography.nav-label}'
    iconSize: 18px
  screen-header:
    titleTypography: '{typography.screen-title}'
    dateTypography: '{typography.date-label}'
    dateColor: '{colors.text-muted}'
  sync-indicator:
    # DL-V2-24: small dot, header of every space; no visible text
    dotSize: 8px # [ASSUMPTION]
    rounded: '{rounded.full}'
    syncedColor: '{colors.ok}'
    syncingColor: '{colors.accent}'
    offlineColor: '{colors.text-muted}'
    hitArea: '{spacing.touch-target-min}'
  icon:
    # DL-V2-27: one uniform outline icon set replaces the mock emoji
    style: outline
    strokeWidth: 1.75px # [ASSUMPTION]
    color: '{colors.text-muted}'
    activeColor: '{colors.accent-text}'
  calendar-card:
    backgroundColor: '{colors.surface}'
    borderColor: '{colors.line}'
    rounded: '{rounded.card}'
    padding: '{spacing.card-padding}'
  week-day:
    rounded: '{rounded.control}'
    selectedBackgroundColor: '{colors.accent}'
    selectedTextColor: '{colors.on-accent}'
    eventDotColor: '{colors.accent}'
    eventDotSize: 4px
  tile:
    background: 'linear-gradient(160deg, {colors.surface-raised}, {colors.surface})'
    borderColor: '{colors.line}'
    rounded: '{rounded.tile}'
    padding: '{spacing.tile-padding}'
    labelTypography: '{typography.tile-label}'
    labelColor: '{colors.text-muted}'
    valueTypography: '{typography.metric}'
  calorie-ring:
    trackColor: '{colors.surface-raised}'
    progressColor: '{colors.accent}'
    overColor: '{colors.alert}'
    diameterHome: 92px
    strokeHome: 11px
    diameterNutrition: 80px
    strokeNutrition: 9px
    lineCap: round
    valueTypography: '{typography.ring-value}'
    labelColor: '{colors.text-muted}'
  macro-gauge:
    trackColor: '{colors.surface}'
    height: 7px
    rounded: 4px
    proteinColor: '{colors.series-1}'
    carbColor: '{colors.series-2}'
    fatColor: '{colors.series-3}'
    overColor: '{colors.alert}'
    labelTypography: '{typography.body-strong}'
  weight-delta:
    towardGoalColor: '{colors.ok}'
    otherwiseColor: '{colors.text-muted}'
  sparkline:
    strokeColor: '{colors.accent}'
    strokeWidth: 2.5px
    fillOpacity: 0.16
  session-chart:
    series: ['{colors.series-1}', '{colors.series-2}', '{colors.series-3}', '{colors.series-4}', '{colors.series-5}']
    strokeWidth: 2.2px
  measure-pill:
    backgroundColor: '{colors.surface}'
    rounded: '{rounded.pill}'
    typography: '{typography.pill}'
    activeColor: '{colors.accent-text}'
    inactiveColor: '{colors.text}'
  segmented-control:
    backgroundColor: '{colors.surface-raised}'
    rounded: '{rounded.control}'
    padding: '{spacing.1}'
    gap: '{spacing.2}'
    typography: '{typography.segment}'
    inactiveColor: '{colors.text-muted}'
    activeBackgroundColor: '{colors.accent}'
    activeTextColor: '{colors.on-accent}'
    activeRounded: '{rounded.segment}'
  menu-search:
    backgroundColor: '{colors.surface-raised}'
    textColor: '{colors.text-muted}'
    rounded: '{rounded.control}'
  menu-group-title:
    typography: '{typography.group-title}'
    color: '{colors.text-muted}'
  menu-tile:
    backgroundColor: '{colors.surface-raised}'
    rounded: '{rounded.menu-tile}'
    columns: 4
    gap: '{spacing.3}'
    iconSize: 18px
    labelTypography: '{typography.menu-tile-label}'
  button-primary:
    backgroundColor: '{colors.accent}'
    textColor: '{colors.on-accent}'
    rounded: '{rounded.control}'
    typography: '{typography.button}'
    padding: '{spacing.5}'
  button-primary-large:
    backgroundColor: '{colors.accent}'
    textColor: '{colors.on-accent}'
    rounded: '{rounded.control}'
    typography: '{typography.button-large}'
    padding: '{spacing.6}'
  button-secondary:
    backgroundColor: 'transparent'
    borderColor: '{colors.line}'
    textColor: '{colors.text}'
    rounded: '{rounded.control}'
    typography: '{typography.button}'
  meal-add:
    size: 22px
    borderWidth: 1.5px
    borderColor: '{colors.accent}'
    textColor: '{colors.accent-text}'
    rounded: '{rounded.full}'
    hitArea: '{spacing.touch-target-min}'
  list-row:
    borderBottomColor: '{colors.line}'
    paddingVertical: '{spacing.4}'
    typography: '{typography.body}'
    metaTypography: '{typography.caption}'
    metaColor: '{colors.text-muted}'
  compose-field:
    backgroundColor: '{colors.surface}'
    borderColor: '{colors.line}'
    rounded: '{rounded.field}'
    padding: '{spacing.6}'
    typography: '{typography.input}'
    placeholderColor: '{colors.text-muted}'
    micColor: '{colors.accent-text}'
  bottom-sheet:
    backgroundColor: '{colors.surface}'
    borderTopColor: '{colors.line}'
    rounded: '{rounded.sheet}'
    scrimColor: '{colors.scrim}'
---

# NEXUS — Design Spine (redesign v2)

> **The spines win over any mockup on conflict.** Mock data is illustrative.
>
> Distilled from `.decision-log.md` (DL-V2-1 … DL-V2-29). Visual references in `mockups/`: [`key-screens-1.html`](mockups/key-screens-1.html) (approved key screens, DL-V2-22), [`color-themes-2.html`](mockups/color-themes-2.html) (palette, "Fusion A"), [`home-directions-1.html`](mockups/home-directions-1.html) (Accueil direction D3), [`nav-directions-1.html`](mockups/nav-directions-1.html) (navigation). The mocks predate DL-V2-23 … DL-V2-29: their emoji, "● synchro" text, 9–10 px labels and older light-mode values are superseded.
>
> This spine owns how NEXUS **looks**. How it **works** (behavior, states, copy, flows) is in [`EXPERIENCE.md`](EXPERIENCE.md).
>
> **Validation:** no Reviewer Gate was run; Mel froze the spines after the editorial pass (DL-V2-28).
>
> Token convention: keys without a suffix are the **dark** (default) mode; the `-light` suffix is the light-mode value of the same role. Component tokens reference the base name (`{colors.accent-text}`); the implementation resolves it to the `-light` twin in light mode.

## Brand & Style

NEXUS puts one person's whole day in one app: meals, training, weight, notes, dreams, calendar. The redesign exists because that breadth had turned into clutter (DL-V2-5). The posture is **minimal, sporty and professional** (DL-V2-8): each space shows the information needed when it is opened, never everything at once (progressive disclosure).

The look fuses three references Mel chose (DL-V2-11, DL-V2-12): the calm, warm-cream typography of "Warm Minimal", the near-black graphite canvas of a sports app, and a single ember orange with **black text** on top. Black + orange is Strava's energy (DL-V2-7) without Strava's density. The soft rounded tiles come from Mi Fitness (DL-V2-16). The calorie ring and meal list are the MyFitnessPal shapes Mel is used to (DL-V2-7). Dark is the default surface; light is a warm off-white paper version of the same system (DL-V2-9).

## Colors

**Orange only (DL-V2-25).** There is one accent, the ember orange, used for action and progress and never for decoration. Everything else is black / graphite, grey and cream. The **per-module category colors of the current app are retired**: `catNotes`, `catDreams`, `catHabits`, `catNutrition`, `catSport`, `catCalendar`, `catGraph`, `catPeople` in `apps/mobile/src/theme/tokens.ts`. No space, module, tile or object type gets its own hue. The only other hues are functional: the data series, OK green and alert red.

- **Graphite canvas (`#15181D`)** is the dark-mode background. Surfaces step up in tone: `#1C2027` (cards, bottom bar) and `#262B33` (tiles' gradient start, segmented control, menu tiles, ring track). Hairlines are `#2F3540`.
- **Cream text (`#F3EDE4`) / warm grey (`#A89F94`)** are the primary and secondary text in dark mode. They are warm, not blue-grey: the "Warm Minimal" spirit on a graphite canvas (DL-V2-12).
- **Ember orange (`#FF6B1A`)** is `{colors.accent}`, identical in dark and light (DL-V2-12). It fills primary buttons, the active sub-tab, the selected day, the calorie ring, gauges, the first data series and the "syncing" dot. Anything placed **on** orange is `{colors.on-accent}` `#121316` (black text on orange, DL-V2-11).
- **Orange as text** is `{colors.accent-text}`: `#FF6B1A` in dark mode and **`#B8440A` in light mode** (links, small figures, "+ repas", "Refaire", active nav label). `#FF6B1A` as text on the light canvas is only 2.67:1 and is never used that way (DL-V2-12).
- **Orange as a graphic on white** (ring, gauge, sparkline, sync dot in light mode) measures **2.85:1**, below the 3:1 non-text target. This is **accepted** (DL-V2-27). DL-V2-12 fixed a single orange for both modes, and darkening it in light mode would break that. Every orange graphic also has its value in text (the ring's "1 070 restantes", gauge "82/173 g", the sync dot's TalkBack label), so the orange never carries meaning alone.
- **Warm paper (light)** uses bg `#FAF7F2`, surfaces `#FFFFFF` / `#F1ECE4`, hairlines `#E6DFD5`, text `#1C1917` and secondary text `#736A60` (DL-V2-12).
- **Data series** are, in dark mode: `{colors.series-1}` orange, `{colors.series-2}` gold `#F5C04A`, `{colors.series-3}` warm grey `#A89F94`, `{colors.series-4}` blue `#6FA8DC`, `{colors.series-5}` mauve `#C98BDB` (DL-V2-12, DL-V2-27). The light twins are `#FF6B1A` / `#C7841C` / `#8C8378` / `#3A78B5` / `#9A5AB0` (DL-V2-27). They are used in order for workout routines (Push · Pull · Jambes, then a 4th and 5th routine) and for the three macros (Protéines · Glucides · Lipides). Series are data colors, not module colors.
- **OK green**: `#6BBF7A` dark, **`#348144` light** (4.5:1 as text, DL-V2-27). Used for the "synced" dot and for a weight delta moving **toward** the goal.
- **Alert red**: **`#F26D70` dark** (5.6:1 on surface) and **`#C93F43` light** (4.6:1), set by DL-V2-27. Used for errors and for **over-goal** calories / macros ("kcal en trop"). This is the current app's behavior, restyled.
- **Scrim (`#00000099`)** dims content behind bottom sheets [ASSUMPTION — from nav-directions-1].

### Measured contrast (WCAG 2.x relative luminance)

| Pair | Ratio | Use | Verdict |
|---|---|---|---|
| `#121316` on `#FF6B1A` (on-accent / accent) | 6.52 | Button labels, active segment, selected day | AA ✓ (log: 6,5) |
| `#F3EDE4` on `#15181D` / `#1C2027` / `#262B33` | 15.29 / 14.04 / 12.23 | Dark text | AAA ✓ |
| `#A89F94` on `#15181D` / `#1C2027` / `#262B33` | 6.82 / 6.26 / 5.46 | Dark secondary text, offline dot | AA ✓ |
| `#FF6B1A` on `#15181D` / `#1C2027` / `#262B33` | 6.24 / 5.73 / 4.99 | Dark orange text, syncing dot | AA ✓ |
| `#F5C04A` on `#1C2027` | 9.74 | Series 2 (dark) | ✓ |
| `#6FA8DC` / `#C98BDB` on `#1C2027` | 6.47 / 6.38 | Series 4 / 5 (dark) | ✓ |
| `#6BBF7A` on `#15181D` / `#1C2027` / `#262B33` | 7.93 / 7.28 / 6.34 | OK delta, synced dot (dark) | AA ✓ |
| `#F26D70` on `#15181D` / `#1C2027` | 6.10 / 5.60 | Alert (dark) | AA ✓ (log: 5,6 on surface) |
| `#1C1917` on `#FAF7F2` / `#F1ECE4` | 16.37 / 14.87 | Light text | AAA ✓ |
| `#736A60` on `#FAF7F2` / `#FFFFFF` / `#F1ECE4` | 4.96 / 5.30 / 4.51 | Light secondary text, offline dot | AA ✓ (tight on surface-raised) |
| `#B8440A` on `#FAF7F2` / `#FFFFFF` / `#F1ECE4` | 5.08 / 5.43 / 4.62 | Light orange text | AA ✓ (log: 5,1) |
| `#FF6B1A` on `#FAF7F2` / `#FFFFFF` | 2.67 / 2.85 | Light accent as text / as graphic | Text ✗ (banned); graphic **accepted** (DL-V2-27) |
| `#C7841C` / `#8C8378` on `#FFFFFF` | 3.11 / 3.73 | Light series 2 / 3 lines | Non-text ✓ (log: 3,1) |
| `#3A78B5` / `#9A5AB0` on `#FFFFFF` | 4.63 / 4.70 | Light series 4 / 5 lines | Non-text ✓ |
| `#348144` on `#FAF7F2` / `#FFFFFF` | 4.50 / 4.81 | Light OK delta ("−1,5"), synced dot | AA ✓ (log: 4,5) |
| `#C93F43` on `#FAF7F2` / `#FFFFFF` | 4.60 / 4.91 | Light alert text ("kcal en trop") | AA ✓ (log: 4,6) |

Every row passes except the light-mode orange graphic, accepted above. Light OK and alert text sit on `bg` or `surface`: on `surface-raised` they drop to 4.09 / 4.18. A color is never the only carrier of meaning (EXPERIENCE.md → Accessibility Floor).

## Typography

**System font (DL-V2-26):** Roboto on Android, the platform system sans on web. No font is loaded or bundled. Honor the OS font scale.

**Size floor (DL-V2-29):** 12 sp for all text; 11 sp only for secondary captions (meta lines, legends). This is the Android accessibility rule; the mocks' 9–10 px labels were display reductions.

Ramp [ASSUMPTION — from key-screens-1, raised to the floor]:
- `{typography.screen-title}` 22/700: the space name ("Aujourd'hui", "Santé", "Sport", "Esprit", "Menu").
- `{typography.metric}` 20/800: a tile's headline figure ("70,0 kg", "↗ 11 %").
- `{typography.ring-value}`: the number inside the ring.
- `{typography.input}` 14: the compose field.
- `{typography.body}` 13: rows and meals.
- `{typography.tile-label}`, `{typography.nav-label}`, `{typography.menu-tile-label}`, `{typography.pill}` 12: tile headers, bottom-bar labels, menu tiles, measure pill.
- `{typography.group-title}` 12/600, uppercase, +0.5 px tracking: section labels ("CETTE SEMAINE · 2 SÉANCES", menu groups).
- `{typography.caption}` 11: meta lines and legends.

Rules:
- Figures are the loudest thing on a tile: heavy weight (800), uncolored except the orange trend figure, the green toward-goal weight delta and red over-goal figures.
- Units are smaller than their figure ("70,0 <small>kg</small>").
- Number formatting is copy: see EXPERIENCE.md → Voice and Tone.

## Layout & Spacing

[ASSUMPTION — from key-screens-1] The spacing scale is 3 / 4 / 6 / 8 / 10 / 12 / 14:
- screen margin `{spacing.screen-margin}` 14;
- vertical gap between blocks `{spacing.block-gap}` 9;
- tile grid gap `{spacing.tile-gap}` 8;
- tile inner padding `{spacing.tile-padding}` 10;
- card inner padding `{spacing.card-padding}` 12;
- bottom bar height `{spacing.bottom-bar-height}` 64, fixed.

Grids:
- **Accueil** (DL-V2-16, D3 "Widgets doux"): header → full-width calendar card → **2-column tile grid**. The Calories tile spans 2 columns; Poids and Séances take 1 column each; Montre spans 2 (DL-V2-20).
- **Space screens** (Santé, Sport, Esprit): header (title + sync dot) → segmented control → content in a single column (cards, button row, list rows).
- **Menu**: search field → groups, each a **4-column grid** of menu tiles.

Content stays in a single column on phone. The page never scrolls horizontally.

## Elevation & Depth

There are no shadows. Depth is tonal: `bg` < `surface` < `surface-raised`, each separated by a 1 px `{colors.line}` hairline. Accueil tiles carry a **soft diagonal gradient** (160°, `surface-raised` → `surface`). It is the only gradient in the system, the "doux" of D3 (DL-V2-16). Bottom sheets sit on `surface` above a `{colors.scrim}` dim. The bottom bar sits on `surface` with a top hairline.

## Shapes

Rounding is soft and sporty; bigger surfaces get bigger radii [ASSUMPTION — from key-screens-1]:

- `{rounded.tile}` 20: Accueil tiles. `{rounded.sheet}` 20: top corners of bottom sheets.
- `{rounded.card}` 16: cards (calendar card, Nutrition summary, charts).
- `{rounded.menu-tile}` / `{rounded.field}` 14: menu tiles, compose field.
- `{rounded.control}` 12: buttons, search field, segmented control, week-strip day.
- `{rounded.segment}` 9: active segment inside the control. `{rounded.pill}` 8: measure pill.
- `{rounded.full}`: ring caps, per-meal "+", event dots, sync dot.

## Components

Visual specs only; what each component does is in EXPERIENCE.md → Component Patterns.

- **Bottom bar**: five items, icon over label: **Accueil · Santé · Sport · Esprit · Menu** (DL-V2-13). `surface` background, top hairline. The active item is in `{colors.accent-text}` (orange in dark, `#B8440A` in light; the key-screens mock used raw `#FF6B1A` in light, which is 2.85:1 as text, and the spine rule wins). Inactive items are `text-muted`. There is no center "+" and no floating button (DL-V2-13).
- **Screen header**: the space title in `screen-title`, the **sync dot** right-aligned (every space, DL-V2-24). Accueil adds a date line ("Mercredi 24 septembre") in `date-label` / `text-muted` above its title "Aujourd'hui".
- **Sync indicator** (DL-V2-24): a small round dot, `{components.sync-indicator.dotSize}` [ASSUMPTION], no visible text. **Green** `{colors.ok}` synced · **orange** `{colors.accent}` in progress · **grey** `{colors.text-muted}` offline. It replaces the mock's "● synchro" text. States and spoken labels: EXPERIENCE.md → State Patterns.
- **Calendar card**: a `surface` card with a **week strip** of 7 day chips (weekday letter over date number). Today is selected (`accent` fill, `on-accent` text), and a 4 px `accent` dot marks days with events. Below the strip, one line gives a dot, the bold time and today's event, then the week's highlights in `text-muted` ("18:30 Séance Push · ven. Dentiste 9:00 · 3 cette semaine").
- **Tile**: gradient surface, hairline border, `rounded.tile`. The header row has the label on the left in `tile-label`/`text-muted` and a context element on the right (action link, delta, pill or icon). Then comes the headline figure or chart, then an optional caption.
  - *Calories tile* (2 cols): header "Calories" + "+ repas" (`accent-text`). The body is the **calorie ring** (92 px, stroke 11) + three **macro gauges**.
  - *Poids tile*: "Poids" + signed delta ("−1,5") in `{components.weight-delta}`: `ok` toward the Profil goal, `text-muted` otherwise (DL-V2-27). Figure "70,0 kg", an orange **sparkline** with a 16 % area fill, caption "estimé aujourd'hui".
  - *Séances tile*: "Séances" + **measure pill** "Vol · Force · %". Figure "↗ 11 %" in `accent-text`, a **session chart** with one line per routine, and the legend "● Push ● Pull ● Jambes".
  - *Montre tile* (2 cols): "Montre" + watch icon. Three figures in `metric-small` with muted units: "8 432 pas", "7 h 12 sommeil", "+320 kcal actives".
- **Calorie ring**: track `surface-raised`, progress `accent`, round caps. It starts at 12 o'clock and fills clockwise with the consumed share. The centre shows the remaining kcal ("1 070") over "restantes" in `text-muted`. **Over goal** (DL-V2-27): the ring and the centre figure switch to `{colors.alert}` (wording in EXPERIENCE.md → State Patterns).
- **Macro gauge**: label + "82/173 g" (grams in `text-muted`), and a 7 px bar on a `surface` track. Protéines use `series-1`, Glucides `series-2`, Lipides `series-3`. Over goal, the bar and its figure switch to `{colors.alert}`.
- **Session chart**: one line per routine, colors in series order (`series-1` … `series-5`, DL-V2-27), no axes on the tile. Sport shows a larger card version titled "Volume par séance" with the same legend.
- **Measure pill**: small segmented text "Vol · Force · %" on `surface`. The active option is bold in `accent-text` (DL-V2-17, validated DL-V2-22).
- **Segmented control (sub-tabs)**: full width under the space header, in a `surface-raised` container with equal-width segments. The active segment has an `accent` fill and bold `on-accent` text; inactive segments are `text-muted`.
- **Menu search**: a search icon + "Aller à… ou rechercher" on `surface-raised`, at the top of the Menu screen.
- **Menu group title + menu tile**: an uppercase group label, then 4-column tiles on `surface-raised` with an outline icon over a short label. Icons stay `text-muted`/`text`; no per-module color.
- **Buttons**:
  - *primary*: `accent` fill, `on-accent` label ("Ajouter un repas");
  - *primary large*: the same at 15 px, standalone (play icon + "Démarrer une séance");
  - *secondary*: hairline outline, `text` label ("Recettes").

  Primary and secondary buttons sit side by side at equal width in a button row.
- **Meal row**: the meal name in bold on the left. On the right, the kcal in `text-muted` and a **per-meal "+"** (22 px outlined orange circle). Food lines follow in `caption`/`text-muted` ("Riz blanc, cuit · 200 g"). An empty meal shows "—". A hairline sits under each meal.
- **List row**: the title on the left (bold for sessions) with a meta line in `caption`/`text-muted`. An optional right column shows the session volume + "Refaire" in `accent-text`. A hairline sits under each row.
- **Compose field**: a `surface` card with a hairline, the placeholder "Nouvelle note…" and an outline mic icon on the right in `accent-text`.
- **Bottom sheet**: `surface`, top radius 20, top hairline, over a `{colors.scrim}` dim.
- **Iconography** (DL-V2-27): **one uniform outline (stroke) icon set** replaces the emoji placeholders of the mocks (⌂ ♥ 🏋 💭 ☰, 🍽 ⚖ 📈 📝 🌙 🕸 🔎 📅 ✅ 👥 👤 ⚙ ⌚ 🎙 ▶). Icons use `{components.icon}`: `text-muted` by default, `accent-text` when active. They are never filled and never multicolor. The choice of library happens at implementation time.

## Do's and Don'ts

| Do | Don't |
|---|---|
| One orange for action and progress, in both modes (DL-V2-25) | Add a second accent |
| Neutral chrome (black / grey / cream) in every module | Keep or reintroduce the retired `cat*` colors (`catNotes`, `catDreams`, `catHabits`, `catNutrition`, `catSport`, `catCalendar`, `catGraph`, `catPeople`) in chrome, tiles, icons or lists (DL-V2-25) |
| Black `#121316` text on orange | White text on orange (`#D24A22` + white measured 4.43:1, rejected in DL-V2-11) |
| `#B8440A` for orange text in light mode | `#FF6B1A` as text on light surfaces |
| Tonal layers + hairlines, one soft gradient on Accueil tiles | Drop shadows, glossy or multi-stop gradients |
| Big heavy figures, small muted labels and units | Colored body text, long labels on tiles |
| Series in fixed order (orange · gold · grey · blue · mauve) for routines and macros | Re-map series colors screen by screen |
| Pair every colored delta with a sign or arrow; weight delta green only toward the goal | Rely on green/red alone; paint every weight loss green |
| `{colors.alert}` for over-goal calories and macros | Alert red for decoration or for neutral states |
| One outline icon set, single color | Emoji, filled or multicolor icons |
| System font (Roboto on Android), 12 sp minimum, 11 sp for captions | Loading or bundling a custom font; text below 11 sp |
| Rounded 20 tiles / 16 cards / 12 controls | Sharp corners or pill-shaped cards |
