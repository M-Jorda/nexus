---
name: NEXUS
status: final
sources:
  - planning-artifacts/prds/prd-NEXUS-2026-06-18/prd.md
created: 2026-06-18
updated: 2026-07-23
color-scheme: system
colors:
  # — Surfaces (light) — warm off-white, not cold grey (DL-UX-12 fusion)
  surface-base: '#FAF6F1'
  surface-raised: '#FFFFFF'
  surface-overlay: '#FFF3E9'
  # — Surfaces (dark) — warm umber-black, deliberately designed, not an inversion (DL-UX-12)
  surface-base-dark: '#1C1712'
  surface-raised-dark: '#26201A'
  surface-overlay-dark: '#302921'
  # — Ink (light)
  ink-primary: '#241C15'
  ink-secondary: '#8A7A6B'
  ink-disabled: '#C9BBA9'
  # — Ink (dark)
  ink-primary-dark: '#F5EFE8'
  ink-secondary-dark: '#B3A392'
  ink-disabled-dark: '#5C5044'
  # — Borders
  border-hairline: '#EFE3D6'
  border-hairline-dark: '#3A3128'
  # — Accent (default — user-customisable in Settings)
  accent: '#FF7A4D'
  accent-dark: '#FF9466'
  accent-2: '#FFB020'
  accent-2-dark: '#FFC257'
  accent-foreground: '#FFFFFF'
  # — Semantic
  success: '#3FAE6B'
  warning: '#FFB020'
  danger: '#E8543A'
  # — Banner triad (2026-07-23) — tinted-surface/border/text set for
  # offline/warning notices (was hardcoded per-screen before: #FFF7E6 /
  # #F5C563 / #8A5A00). Also covers form-validation error text, which no
  # longer gets its own separate red (`danger` already means "something's
  # wrong" — a second near-identical red added nothing).
  warning-surface: '#FFF3DC'
  warning-surface-dark: '#3A2E14'
  warning-border: '#F0C674'
  warning-border-dark: '#6B5424'
  warning-text: '#8A5A00'
  warning-text-dark: '#FFC257'
  # — Category defaults (each user-customisable per item in Settings)
  cat-notes: '#FF7A4D'
  cat-dreams: '#B26BD6'
  cat-habits: '#3FAE6B'
  cat-nutrition: '#FF9142'
  cat-sport: '#E8543A'
  cat-calendar: '#3B82F6'
  cat-graph: '#B26BD6'
  # 2026-07-23 — People module had no category color (PersonRow.tsx's
  # #EC4899 was an orphaned literal); warm rose, distinct from Dreams' orchid.
  cat-people: '#E85D8A'
  cat-people-dark: '#F286A8'
typography:
  display-hero:
    fontFamily: '"Source Serif 4", Georgia, serif'
    fontSize: 32px
    fontWeight: '600'
    lineHeight: '1.1'
    letterSpacing: -0.01em
    note: 'DL-UX-12 — reserved for exactly the one or two hero numbers per screen (e.g. Dashboard habits-count, calories remaining). This is the elegance signal borrowed from the Quiet Editorial exploration: used sparingly, never for every metric. Mobile: platform-available serif (e.g. New York on iOS) or ship Source Serif via a bundled font.'
  display:
    fontFamily: 'Inter, system-ui, sans-serif'
    fontSize: 28px
    fontWeight: '700'
    lineHeight: '1.1'
    letterSpacing: -0.02em
    note: 'Secondary display-size numbers (streak counts, macro percentages) — stays sans-serif so display-hero above keeps its distinctiveness. Mobile uses SF Pro Display / Roboto Bold at equivalent size.'
  title:
    fontFamily: 'Inter, system-ui, sans-serif'
    fontSize: 18px
    fontWeight: '600'
    lineHeight: '1.3'
    note: 'Section headers, card titles. Mobile: SF Pro Semibold / Roboto Medium.'
  body:
    fontFamily: 'Inter, system-ui, sans-serif'
    fontSize: 15px
    fontWeight: '400'
    lineHeight: '1.5'
    note: 'Default content. Mobile: SF Pro Text / Roboto Regular.'
  label:
    fontFamily: 'Inter, system-ui, sans-serif'
    fontSize: 13px
    fontWeight: '500'
    lineHeight: '1.4'
    letterSpacing: 0.12em
    note: 'Tab labels, form labels, chip text. Section-header labels are uppercase with this letter-spacing (DL-UX-12 — borrowed from Quiet Editorial).'
  meta:
    fontFamily: 'Inter, system-ui, sans-serif'
    fontSize: 12px
    fontWeight: '400'
    lineHeight: '1.4'
    note: 'Timestamps, secondary metadata.'
rounded:
  xs: 8px
  sm: 10px
  md: 14px
  lg: 18px
  xl: 24px
  full: 9999px
spacing:
  '1': 4px
  '2': 8px
  '3': 12px
  '4': 16px
  '5': 20px
  '6': 24px
  '8': 32px
  '10': 40px
  '12': 48px
components:
  metric-card:
    background: '{colors.surface-raised}'
    radius: '{rounded.xl}'
    padding: '{spacing.5}'
    shadow: '0 2px 10px rgba(120,70,30,0.07)'
    shadow-dark: 'inset 0 1px 0 rgba(255,255,255,0.05), 0 4px 14px rgba(0,0,0,0.4)'
    note: 'Container for a single key metric (streak, calories remaining, habit count). display-hero (serif) for the one hero number the card leads with; display (Inter) if a card shows a secondary number. Label in meta below. Dark mode: elevation comes from a tone-shift + faint inset highlight, never a naive shadow inversion (DL-UX-12).'
  progress-ring:
    size: 56px
    stroke-width: 5px
    track-color: '{colors.border-hairline}'
    note: 'Circular progress for macros and daily habit completion. Fill color = relevant category color token.'
  category-chip:
    radius: '{rounded.full}'
    padding: '2px 10px'
    font: '{typography.label}'
    note: 'Colored pill showing entry type. Background = category color at 15% opacity; text = category color full.'
  entry-row:
    height: 56px
    radius: '{rounded.md}'
    divider: '{colors.border-hairline}'
    note: 'Standard list row: leading category chip or dot, content (title + meta line), trailing action.'
  habit-row:
    height: 64px
    note: 'Extends entry-row. Leads with color dot (habit color), name + streak counter, trailing check circle. Check animates on tap.'
  event-chip:
    height: 22px
    radius: '{rounded.xs}'
    font: '{typography.meta}'
    note: 'Compact calendar event pill inside day cell. Background = cat-calendar at 20%; text = cat-calendar. Truncated to one line.'
  quick-capture-fab:
    size: 56px
    radius: '{rounded.full}'
    background: '{colors.accent}'
    icon-color: '{colors.accent-foreground}'
    shadow: '0 4px 12px rgba(79,127,250,0.35)'
    note: 'Floating action button fixed bottom-center above tab bar on mobile. Triggers Quick Capture sheet.'
  sync-badge:
    radius: '{rounded.full}'
    background: '{colors.warning}'
    size: 8px
    note: 'Small dot on the tab bar home icon when pending sync entries exist. No count label — presence only.'
  dashboard-widget:
    radius: '{rounded.xl}'
    shadow: '{components.metric-card.shadow}'
    note: 'DL-UX-13. Mobile Dashboard only. One of 7 (Habitudes, Notes, Rêves, Nutrition, Poids, Calendrier, Idea Graph). Long-press any widget enters edit mode for the whole stack.'
  dashboard-edit-badge:
    size: 22px
    radius: '{rounded.full}'
    background: '{colors.danger}'
    icon-color: '{colors.accent-foreground}'
    note: 'DL-UX-13. ✕ badge shown top-left of each widget in Dashboard edit mode. Explicit tap target — the only way to remove a widget.'
---

> Mobile superseded by `ux-NEXUS-2026-09-24` (2026-09-24). Still the reference for the web app.

## Brand & Style

NEXUS is a personal command centre — private, local, and owned entirely by its user. The visual language reflects this: dense with meaning, never noisy. Information fills the screen because it earns its place; decoration does not appear.

**2026-07-22 revision (DL-UX-12):** the original direction (cold neutral greys, single clinical blue) tested as unpleasant to use in practice — Mel's own words: "it's not agreeable to use, and I need it to make me want to keep improving it." The system moved to a **warm** palette (cream surfaces, coral + amber accent) refined by an **editorial typographic discipline** — a serif face reserved for exactly the hero numbers per screen, uppercase spaced section labels, and hairline dividers replacing some shadowed cards. The result stays "dense with meaning, never noisy" — it just no longer reads as cold to get there.

Three inspirations drive the aesthetic: **Google Calendar**'s colour-coded clarity, **MyFitnessPal**'s data-forward card layout, and **Mi Fitness**'s sleek dark surfaces with bold metric numbers — now filtered through a warmer, more editorial hand.

The key discipline: **colour carries meaning**. Every category has a colour; that colour is the user's to customise. The accent colour signals the one primary action per screen. No colour is decorative.

Tone is efficient, technical, and personal: NEXUS is Mel's system, not a product trying to motivate him.

## Colors

Two surface stacks — light and dark — follow the OS setting by default (`color-scheme: system`). Users can override to light or dark in Settings. **Dark mode is a deliberately-designed second theme, not an inversion of the light one** (DL-UX-12) — see Elevation & Depth below for why.

The **category palette** (`cat-*` tokens) is the system's backbone, now recast in the warm register: Notes (coral), Dreams (orchid), Habits (green), Nutrition (warm orange), Sport (terracotta-red), Calendar (kept blue — deliberately, for legibility against the warm ground on a calendar surface), Graph (orchid, shared with Dreams), People (warm rose, added 2026-07-23). Each carries a default; users customise per item. Category colours appear at full opacity on chips and icons, and at 15% opacity on card backgrounds and row fills.

The **banner triad** (`warning-surface` / `warning-border` / `warning-text`) is a tinted-surface treatment for non-blocking notices (offline banners, unreachable ingredient database) — a lighter, warmer read than firing the full-saturation `warning` colour at a whole card. Form-validation error text uses `danger` directly rather than a separate error colour — one red in the system, not two near-identical ones.

The **accent** is a two-tone coral + amber pairing (`colors.accent` #FF7A4D / `colors.accent-2` #FFB020, brightened to #FF9466 / #FFC257 in dark mode to hold contrast on the warm-dark ground). It marks the primary action on any given screen — the FAB, the primary button, the active tab underline — and nothing else.

Avoid: multiple chromatic accents competing on the same screen; saturated fills behind text; gradient backgrounds outside the FAB; red for anything that is not genuinely destructive; cold/blue-grey neutrals anywhere in the system (the warmth is the point).

## Typography

Inter on web; platform-native (SF Pro / Roboto) on mobile, **plus a serif face (Source Serif 4 / platform equivalent) reserved exclusively for `display-hero`** — the one or two hero numbers per screen (DL-UX-12). This pairing is the system's elegance signal: used sparingly, it stays striking; used everywhere, it would just be a font swap.

Weights: 600 for `display-hero` (serif), 700 for `display` (secondary metric numbers, stays Inter), 600 for `title`, 500 for `label` (section labels are uppercase, `letter-spacing: 0.12em`), 400 for `body` and `meta`.

`display-hero` and `display` exist exclusively for key metric numbers. Neither is ever used for headings or marketing copy. A screen leads with at most one `display-hero` number; everything else stays `display` or smaller.

Dynamic type on mobile: all sizes scale with system font size setting without truncating interactive elements.

## Layout & Spacing

4-base scale (4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48 px). Cards breathe at `spacing.5` (20px) internal padding. Section gaps use `spacing.6` (24px). The tightest gap — between a label and its value — uses `spacing.2` (8px).

**Web (PC):** fixed left sidebar (240px) for primary navigation; main content area capped at 1100px with a 24px gutter on each side. Dashboard uses a 2-column card grid; detail views are single-column.

**Mobile:** single-column always. 16px horizontal margins. Tab bar fixed at bottom (safe-area-inset aware). Quick Capture FAB sits above the tab bar, centred.

Information density is **intentional but bounded**: a Dashboard card shows one metric prominently and one secondary label. It does not show three metrics at equal size. When a card needs to show more, it uses a mini list inside the card, not more typography sizes.

## Elevation & Depth

Three levels only:
- **Flat** (`surface-base`): screen background, section dividers.
- **Raised** (`surface-raised` + `shadow: {components.metric-card.shadow}` — a warm-toned, lightened shadow): cards, entry rows. The Streaks widget specifically drops its card in favour of a hairline-divided flat block (DL-UX-12, borrowed from the Quiet Editorial exploration) — the one deliberate exception to "cards for raised content."
- **Floating** (shadow: `0 10px 26px rgba(120,70,30,0.16)`): modals, bottom sheets, the Quick Capture FAB.

**Dark mode does not collapse shadows to flat surface tones alone (revised from the original spec, DL-UX-12).** A brown-toned shadow is invisible on an already-dark warm ground, so elevation in dark mode instead combines a tone-shift (`surface-base-dark` → `surface-raised-dark`) with a faint inset top highlight (`inset 0 1px 0 rgba(255,255,255,0.05)`) plus an ambient dark shadow — the standard dark-UI elevation technique. This is a deliberate redesign, not an inversion of the light-mode values.

## Shapes

`rounded.xl` (24px) for dashboard cards — generous and organic, warmer than a mechanical 20px. `rounded.lg` (18px) for modal sheets. `rounded.md` (14px) for entry rows and form inputs. `rounded.sm` (10px) for chips inside rows. `rounded.full` for FAB, progress indicators, and status dots.

Nothing is sharp (0px). Nothing is pill-shaped for large surfaces.

## Components

See YAML frontmatter for token-level specs. Narrative notes:

**Metric card** — the primary Dashboard building block. One `display-hero` (serif) or `display` (Inter) number, one `meta` label below it (e.g., "kcal remaining", "habits done"). Optional progress ring at the right edge for percentage-based metrics. Card background may carry the relevant category colour at 10% opacity for identity.

**Progress ring** — 56px diameter, 5px stroke. Used for macro breakdown (protein / carb / fat as three separate rings in a cluster), habit daily completion rate, and calendar month completion. Fill colour = category token. Unfilled track = `border-hairline`.

**Category chip** — used on Note and Dream rows to show type at a glance. Background at 15% category opacity; text at full opacity. Never truncated; list rows show at most two chips.

**Habit row** — the core of the Habits tab. Left: coloured dot (habit's custom colour). Centre: habit name in `body`, streak count in `meta` (e.g., "12-day streak"). Right: a 40×40 check circle. Unchecked = `border-hairline` outline; checked = category colour fill with a white checkmark. Tap animates the fill.

**Quick Capture FAB** — always visible on mobile (except during full-screen text editing). Coral→amber gradient, 56px, centred above tab bar. Tap opens the Capture bottom sheet.

**Sync badge** — a single 8px dot on the Dashboard tab icon when offline entries are pending sync. Warning amber. Disappears after sync completes.

**Dashboard widget / edit mode** (DL-UX-13) — the Dashboard is a user-reorderable stack of up to 7 widgets. Long-press any widget enters edit mode: every widget gains a `dashboard-edit-badge` (✕, top-left) and becomes drag-reorderable; a trailing "+ Ajouter un widget" row lists anything currently removed. "Terminé" in the header exits. See `EXPERIENCE.md.Component Patterns` for full behavioural rules.

→ Layout references: [`mockups/dashboard-mobile-light.html`](mockups/dashboard-mobile-light.html) · [`mockups/dashboard-mobile-dark.html`](mockups/dashboard-mobile-dark.html) — the current Dashboard direction (DL-UX-12). `mockups/dashboard-mobile-superseded-2026-06-18.html` kept for history only; spines win on conflict.

## Do's and Don'ts

| Do | Don't |
|---|---|
| Use category colour at 10–15% opacity for card identity fills | Fill entire card with a saturated category colour |
| One `display-hero` or `display` number per card — the thing that matters most | Show three metrics in `display` size on the same card |
| Reserve `display-hero` (serif) for one or two numbers per screen | Apply the serif face broadly — it stops reading as a signal |
| Accent colour on the one primary action per screen | Use accent for decorative borders, hover states, or icons |
| Sync badge as presence-only (dot, no count) | Show a badge count for offline entries |
| In dark mode, elevate cards via tone-shift + faint inset highlight | Naively invert light-mode shadow values — a warm shadow disappears on a dark warm ground |
| `rounded.xl` for cards, `rounded.md` for rows — consistent radius vocabulary | Mix radius sizes arbitrarily |
| Warm neutrals throughout (cream / umber), even in dark mode | Cold blue-grey neutrals anywhere in the system |
| Microcopy that is terse and factual ("Synced." "12-day streak.") | Motivational language ("You're crushing it! 🔥") |
