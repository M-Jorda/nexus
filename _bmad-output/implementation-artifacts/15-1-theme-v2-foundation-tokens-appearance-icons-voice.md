---
baseline_commit: bd22ef779ee6d0cbbe89fca97e7c7bdbeed7d743
---

# Story 15.1: Theme v2 foundation — tokens, appearance, icons, voice

Status: done

## Story

As Mel,
I want the whole mobile app to wear the v2 identity — graphite dark by default, one ember orange with black text on it, system font, outline icons, and "tu" everywhere — with a setting to choose Sombre / Clair / Comme le téléphone,
so that NEXUS looks like the app we designed before the navigation itself is rebuilt (15.2+).

**Scope:** colors, appearance, font, icons, microcopy voice. **Navigation is NOT changed** (still Dashboard · Capture · Santé · Habitudes — Story 15.2). Layout/spacing/radii of existing screens are NOT reworked (later stories). Mobile only (`apps/mobile`); web untouched.

## Acceptance Criteria

1. **Tokens v2.** `src/theme/tokens.ts` holds the DESIGN.md v2 palette for both modes (mapping table in Dev Notes). Existing `ThemeColors` keys keep their names (79 files use `useTheme()`), new keys are added (`accentText`, `series1`…`series5`, `scrim`), and the eight `cat*` keys are **removed** from the type and both color sets. `npx tsc --noEmit` passes.
2. **No module colors left.** Every former `cat*` call site (12 files, list in Dev Notes) uses a v2 token instead, following the mapping rule: action/progress → `accent`; data series → `series1…5`; identity decoration (dream/people chips, category dots) → `inkSecondary` / `surfaceOverlay`. `grep -rE "cat(Notes|Dreams|Habits|Nutrition|Sport|Calendar|Graph|People)" app src` returns nothing.
3. **Black on orange.** `accentForeground` = `#121316` in both modes, so every label on an orange fill (49 files) turns black without editing them. Spot-check: primary buttons, active segments, FAB, selected chips.
4. **Appearance setting.** Réglages shows an **Apparence** section *above* the server address: three options "Sombre" · "Clair" · "Comme le téléphone" (one selected, 48 dp rows). Choosing one applies instantly app-wide, including native Alerts and pickers; the choice survives an app restart. **Default when never set = Sombre.**
5. **Follow-the-phone works.** With "Comme le téléphone", switching the phone's dark mode while NEXUS is open updates the app live.
6. **Status bar & root background.** Status-bar icons are light on the dark theme and dark on the light theme; no white flash on cold start or on screen transitions in dark mode.
7. **Widgets.** The capture and calendar home-screen widgets render with the v2 palette and follow the same appearance preference as the app (not the raw phone setting), even when the app has not been opened since boot.
8. **System font.** The bundled serif (`SourceSerif4`) is gone: no `useFonts` gate on the splash screen, the font file removed, `MetricCard` renders its hero number in the system font at weight 800.
9. **No shadows.** `shadow.card` / `shadow.float` produce no visible shadow in either mode (tonal depth + hairlines, DESIGN.md → Elevation & Depth); each of the 9 call sites still reads as a separate surface (hairline `borderHairline` border added where there was none).
10. **Outline icons.** A single `Icon` component (`src/components/ui/Icon.tsx`) wraps `lucide-react-native`; `TabIcon` renders through it; the 24 UI emoji used as icons (15 files) are replaced by `Icon`. **User-chosen habit icons (FR-7) and any emoji inside user content are NOT touched.**
11. **Orange as text.** Places where orange is *text or an icon on the page background* use `accentText` (`#B8440A` in light, `#FF6B1A` in dark): at minimum the root Stack `headerTintColor`, the tab bar active tint, and every call site touched by this story. (A full sweep is Story 15.8.)
12. **"Tu" everywhere.** No "vous / votre / vos / Vérifiez / Connectez-vous / Créez / Appuyez / Consultez / Posez / avez-vous / pensez-vous" left in user-facing strings (`app/`, `src/`); rewritten in the short, factual "tu" voice (EXPERIENCE.md → Voice and Tone, DL-V2-23).
13. **Nothing else regresses.** All existing screens open and work as before in both modes; `npx expo export:embed` bundles; the local Android build runs on Mel's phone.

## Tasks / Subtasks

- [x] **T1 — Tokens v2** (AC 1, 3, 9)
  - [x] Rewrite `darkColors` / `lightColors` per the mapping table; add `accentText`, `series1..5`, `scrim` to `ThemeColors`; delete the `cat*` keys and their comments.
  - [x] Update the header comment: mirrors `ux-designs/ux-NEXUS-2026-09-24/DESIGN.md` (v2), not the 2026-06-18 one.
  - [x] `shadow.light/dark.card/float` → no shadow (`shadowColor: 'transparent'`, `shadowOpacity: 0`, `elevation: 0`); keep the object shape so the 9 call sites compile. Update the comment (DESIGN.md v2: no shadows).
  - [x] `typography.displayHero`: drop `fontFamily`, set `fontWeight: '800'`; delete `fontFamily.serif` (keep `fontFamily.sans: undefined` only if still referenced — otherwise delete `fontFamily`).
- [x] **T2 — Replace `cat*` call sites** (AC 2) — one by one, per the table in Dev Notes.
- [x] **T3 — Appearance preference** (AC 4, 5, 6)
  - [x] New `src/lib/appearance-prefs.ts` (same shape as `training-prefs.ts`): key `ui.appearance`, type `AppearancePref = 'dark' | 'light' | 'system'`, `getAppearance()` (default `'dark'` when unset/invalid), `setAppearance()`, and `applyAppearance(pref)` → `Appearance.setColorScheme(pref === 'system' ? 'auto' : pref)`.
  - [x] `app/_layout.tsx` bootstrap: read + apply the preference **before** `setIsReady(true)` (inside the existing try, failure → apply `'dark'`), so the first frame is already in the right scheme.
  - [x] `app.json`: `userInterfaceStyle` `"light"` → `"automatic"`; install `expo-system-ui` with `npx expo install expo-system-ui` (required on Android for `userInterfaceStyle`, see Latest Tech); in the root layout, set the root background with `SystemUI.setBackgroundColorAsync(theme.colors.surfaceBase)` whenever the scheme changes.
  - [x] Status bar: render `<StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />` (`expo-status-bar`, already installed) once in the root layout.
  - [x] New `src/components/settings/AppearanceSection.tsx`: section title "Apparence", three radio rows, selected row marked with a check icon + `accentText`; `accessibilityRole="radio"` + `accessibilityState={{ checked }}`; min height 48. Insert at the top of `app/settings/index.tsx`.
- [x] **T4 — Widgets** (AC 7)
  - [x] `CaptureWidget.tsx` / `CalendarWidget.tsx` currently pick colors with `Appearance.getColorScheme()`. Make each widget's render entry (`*/widget-task-handler.ts(x)`) resolve the scheme from `getAppearance()` (`'system'` → `Appearance.getColorScheme()`) and pass `colors` (or the scheme) as a prop to the widget component. The widget handler is async, so awaiting `database.localStorage` there is fine.
  - [x] Settings → changing Apparence also asks the widgets to re-render (`requestWidgetUpdate` from `react-native-android-widget` for both widget names), so they don't stay on the old palette until their next scheduled update.
- [x] **T5 — Font** (AC 8)
  - [x] Remove `useFonts` / `fontsLoaded` from `app/_layout.tsx` (splash hides on `isReady` only) and delete `assets/fonts/SourceSerif4-Variable.ttf` (check nothing else references it: `grep -rn SourceSerif app src app.json`).
  - [x] `MetricCard.tsx`: remove the serif `fontFamily` usage and its comment.
- [x] **T6 — Icons** (AC 10)
  - [x] `npx expo install lucide-react-native` (pure JS on top of the installed `react-native-svg`; no native rebuild needed for this one).
  - [x] `src/components/ui/Icon.tsx`: `<Icon name size color strokeWidth={2} />` mapping a small closed union of NEXUS names → lucide components (import each icon by name — never `import * as`, to keep the bundle small). Default color `inkSecondary`.
  - [x] `TabIcon.tsx`: keep its props/`TabIconName` (15.2 changes the tabs), render via `Icon` (dashboard → `LayoutGrid`, capture → `PenLine`, sante → `Heart`, habits → `SquareCheck`). Remove the hand-drawn paths.
  - [x] Replace UI emoji in the 15 files (list in Dev Notes) with `Icon`; keep `accessibilityLabel` on icon-only buttons.
- [x] **T7 — Voice "tu"** (AC 12) — rewrite every string listed in Dev Notes; then `grep -rniE "\b(vous|votre|vos)\b|Vérifiez|Connectez-vous|Créez|Appuyez|Consultez|Posez" app src` returns nothing user-facing.
- [x] **T8 — Accent as text** (AC 11): add `accentText`; use it for root Stack `headerTintColor`, tabs `tabBarActiveTintColor`, and orange text/icons in files touched by T2/T6.
- [x] **T9 — Verify** (AC 13): `npx tsc --noEmit`; Prettier on changed files with **exactly** `npx prettier --no-config --semi --single-quote --print-width 120 --trailing-comma all --write <files>` (the root `.prettierrc` is `semi: false` / width 100 and would rewrite every mobile file — this command reproduces existing mobile files byte-for-byte); `npx expo export:embed --platform android …` bundles; local Android build (`npx expo prebuild --clean` + `cd android && ./gradlew assembleDebug`) because of `expo-system-ui` + the `app.json` change; walk every screen in dark and light.

## Dev Notes

### Source of truth
- Visual: `_bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-09-24/DESIGN.md` (status final) — tokens in its YAML front matter; measured contrast table in § Colors.
- Behavior/voice: `…/EXPERIENCE.md` → Voice and Tone, Accessibility Floor; DL-V2-9/11/12/21/23/25/26/27 in `.decision-log.md`.
- Scope/sequence: `planning-artifacts/sprint-change-proposal-2026-09-24.md` § 4.4 (Story 15.1) and architecture.md → Frontend Architecture — Mobile → "Theme & navigation (v2)".

### Token mapping (existing key → v2 value)

| `ThemeColors` key | Role (DESIGN v2) | Dark | Light |
|---|---|---|---|
| surfaceBase | bg | `#15181D` | `#FAF7F2` |
| surfaceRaised | surface | `#1C2027` | `#FFFFFF` |
| surfaceOverlay | surface-raised | `#262B33` | `#F1ECE4` |
| inkPrimary | text | `#F3EDE4` | `#1C1917` |
| inkSecondary | text-muted | `#A89F94` | `#736A60` |
| inkDisabled | disabled (not in DESIGN; WCAG-exempt) | `#6B655E` | `#B5ADA3` |
| borderHairline | line | `#2F3540` | `#E6DFD5` |
| accent | accent | `#FF6B1A` | `#FF6B1A` |
| **accentText** (new) | accent-text | `#FF6B1A` | `#B8440A` |
| accent2 | series-2 | `#F5C04A` | `#C7841C` |
| accentForeground | on-accent | `#121316` | `#121316` |
| success | ok | `#6BBF7A` | `#348144` |
| warning | (gold, offline/warning only) | `#F5C04A` | `#C7841C` |
| warningSurface | tinted surface | `#2A2518` | `#FBF1DC` |
| warningBorder | | `#5A4A22` | `#E9CF94` |
| warningText | | `#F5C04A` | `#8A5A00` |
| danger | alert | `#F26D70` | `#C93F43` |
| **series1…5** (new) | data series | `#FF6B1A` `#F5C04A` `#A89F94` `#6FA8DC` `#C98BDB` | `#FF6B1A` `#C7841C` `#8C8378` `#3A78B5` `#9A5AB0` |
| **scrim** (new) | sheet backdrop | `#00000099` | `#00000099` |

`inkDisabled` and the warning triad are not DESIGN tokens; values above are implementation choices in the v2 spirit (warning = the gold of series-2). Note: `success` light `#348144` is 4.5:1 on `surfaceBase` but only 4.09:1 on `surfaceOverlay` — don't put small green text on `surfaceOverlay`. `HexColor` requires `#RRGGBB` or `#RRGGBBAA`; `#00000099` is fine.

### `cat*` call sites (12 files, 24 usages outside tokens.ts)
`app/chat.tsx`(1), `app/(tabs)/capture.tsx`(1), `app/dreams/new.tsx`(3), `app/dreams/[id].tsx`(1), `app/people/[id].tsx`(2), `app/search.tsx`(1), `src/components/workouts/ProgressChart.tsx`(2), `src/components/workouts/SetRow.tsx`(4), `src/components/workouts/WorkoutsSegment.tsx`(2), `src/components/capture/DreamEditModal.tsx`(2), `src/components/people/PersonRow.tsx`(1), `src/components/nutrition/NutritionSummary.tsx`(1). Read each usage in context: charts/progress → `accent` or `seriesN`; chip/badge/dot backgrounds → `surfaceOverlay` with `inkSecondary` text; check circles / completed state → `accent` (+ `accentForeground` for the tick).

### UI emoji (24 occurrences, 15 files)
`app/workouts/[id].tsx`, `app/nutrition/ingredient-search.tsx`, `app/dreams/new.tsx`, `app/(tabs)/index.tsx`, `app/nutrition/recipes.tsx`, `src/components/workouts/SetRow.tsx`, `app/people/new.tsx`, `src/components/nutrition/NutritionTargetsSheet.tsx`, `src/components/workouts/ExerciseRow.tsx`, `src/components/capture/DreamEditModal.tsx`, `app/nutrition/recipe-edit.tsx`, `src/components/habits/HabitFormModal.tsx`, `src/components/habits/HabitRow.tsx`, `app/profile.tsx`, `src/components/capture/VoiceRecorder.tsx`. Found with `grep -rnP '[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}]' app src --include='*.tsx'`. Exact mapping (lucide name):

| Where | Glyph | → Icon |
|---|---|---|
| `app/workouts/[id].tsx:378, 403, 489` | ✎ (edit hint after a value) | `Pencil` (size ~12, `inkSecondary`) |
| `app/nutrition/ingredient-search.tsx:114`, `app/nutrition/recipes.tsx:74` | ★ / ☆ favorite | `Star` — filled (`fill={accent}`) when favorite, outline otherwise |
| `app/nutrition/recipes.tsx:32` | "★ la garde." inside a sentence | rewrite the sentence without the glyph: "Une recette non favorite est supprimée après 10 jours sans utilisation ; mets-la en favori pour la garder." |
| `app/(tabs)/index.tsx:107, 110, 115, 118` | 🔎 💬 👤 ⚙️ header buttons | `Search`, `MessageCircle`, `User`, `Settings` (these header icons disappear in 15.2 — still convert them now) |
| `app/people/new.tsx:157`, `app/profile.tsx:324`, `app/nutrition/recipe-edit.tsx:151` | ✕ remove | `X` |
| `app/dreams/new.tsx:186`, `DreamEditModal.tsx:181` | "#symbol ✕" chip | text `#symbol` + `X` icon (size ~12) |
| `SetRow.tsx:332`, `HabitRow.tsx:43` | ✓ check mark in the check circle | `Check` in `accentForeground` |
| `ExerciseRow.tsx:55` | "✓ " before a done exercise name | `Check` (size ~14, `accentText`) |
| `ExerciseRow.tsx:69` | 📈 progression button | `ChartLine` (keep its `accessibilityLabel`) |
| `NutritionTargetsSheet.tsx:118, 128` | ✓ / ⚠ consistency | `Check` (`success`) / `TriangleAlert` (`warning`) |
| `VoiceRecorder.tsx:166` | 🎙️ | `Mic` |

**Leave untouched:** `HabitFormModal.tsx:12` `DEFAULT_ICON = '✅'` — it is the default *user-chosen* habit icon (FR-7), stored as data and rendered as the habit's own icon; and the `ExerciseRow.tsx:7` code comment. Verify lucide names against the installed version (`node -e "console.log(Object.keys(require('lucide-react-native')).includes('ChartLine'))"`) — lucide renames icons across majors.

### "vous" strings to rewrite (all found, `.tsx`)
`app/(auth)/login.tsx:58,113` · `app/widget-capture.tsx:82` ("Qu'avez-vous en tête ?" → "Qu'as-tu en tête ?") · `app/chat.tsx:46,65` · `app/search.tsx:63,69` · `app/habits/[id].tsx:25` · `app/graph/index.tsx:28` · `app/(tabs)/habits.tsx:78` · `app/(tabs)/index.tsx:33,61,218` · `app/nutrition/ingredient-search.tsx:81` · `app/(tabs)/sante.tsx:192,201` · `app/nutrition/barcode-scan.tsx:112` · `src/components/capture/NoteEditModal.tsx:64` · `app/dreams/new.tsx:155` · `src/components/capture/DreamEditModal.tsx:123` · `app/(tabs)/capture.tsx:116` · `src/components/capture/CaptureSheet.tsx:224` · `src/components/health/WeightLogEditModal.tsx:47` · `src/components/calendar/EventFormModal.tsx:137,138` · `src/components/nutrition/MealEntryEditModal.tsx:98`. Also imperative forms without "vous" ("Vérifiez…", "Connectez-vous…", "Réessayez") → "Vérifie…", "Connecte-toi…", "Réessaie". Keep it short and factual — no exclamation marks, no "Bonjour Mel".

### Files being modified — current state and what to preserve
- **`src/theme/tokens.ts`** (218 lines): `ThemeColors`, `lightColors`, `darkColors`, `shadow`, `rounded`, `spacing`, `fontFamily`, `typography`. `HexColor` typing exists so widgets can pass colors to `react-native-android-widget` without casts — keep it. **Do not rename existing keys** and **do not change `rounded` / `spacing` / other typography values** in this story (15.2+ adds the v2 layout tokens when components need them).
- **`src/theme/useTheme.ts`**: returns `{ scheme, colors, shadow, rounded, spacing, typography }` from `useColorScheme()`. **Keep it as is**: `Appearance.setColorScheme` makes `useColorScheme()` return the override, so no context/provider is needed (the architecture's "ThemeProvider" idea is satisfied by the native override — simpler, and it also themes native Alerts/pickers). Update only its comment.
- **`app/_layout.tsx`**: bootstrap (ui.store hydrate → silent refresh → `setIsReady`), network monitor, sync executor, splash gated on `isReady && fontsLoaded`, Stack with protected groups, widget modals registered outside the auth groups (Story 10.7/10.8 — **keep that placement**). Add: appearance apply in bootstrap, `StatusBar`, `SystemUI` background; remove the font gate.
- **`app/settings/index.tsx`**: server URL input + save (navigates back) + `HealthConnectSection`. Add `AppearanceSection` at the top; the save button still only saves the URL.
- **`src/components/ui/TabIcon.tsx`**: hand-drawn Feather-style paths on `react-native-svg`, chosen to avoid a native rebuild. lucide is also pure JS on `react-native-svg`, so that rationale still holds.
- **Widgets** (`src/widgets/*/`): components cannot use hooks; colors come from `darkColors`/`lightColors` through `Appearance.getColorScheme()`. A headless widget render can happen without the app's bootstrap having run, so **the app-level `Appearance.setColorScheme` override cannot be relied on there** — hence reading the stored preference in the handler.
- **`app/(tabs)/_layout.tsx`**: tabs + presence-only sync badge using `warning`. Only the active tint changes (`accentText`) and inactive stays `inkDisabled` → change to `inkSecondary` (DESIGN: inactive = text-muted).

### Architecture compliance
- Local, non-synced phone preferences live in WatermelonDB `database.localStorage` (`training-prefs.ts`, `health-sync.ts`) — follow that, not SecureStore (SecureStore is for secrets + `pcBaseUrl`).
- Colors only through `useTheme()` / tokens; no raw hex in screens (currently 0 — keep it 0).
- UI strings French only.

### Latest tech (checked 2026-09-24)
- **React Native 0.85 `Appearance.setColorScheme('light' | 'dark' | 'auto')`** — app-level override, applies to native elements (Alerts, Pickers) and `useColorScheme()`. `'unspecified'` is deprecated → use `'auto'` for "Comme le téléphone". [reactnative.dev/docs/appearance]
- **Expo `userInterfaceStyle`**: `"automatic"` follows the system; on Android it is **ignored unless `expo-system-ui` is installed** in a development build. Changing it + adding the module = native change → local rebuild. [docs.expo.dev/develop/user-interface/color-themes]
- **`lucide-react-native` 1.48.0**: peers `react ^19`, `react-native *`, `react-native-svg ^12–15` → compatible with react 19.2.3 / RN 0.85.3 / react-native-svg 15.15.4.
- Stack: expo ~56.0.17, expo-router ~56.2.16, expo-status-bar ~56.0.4, react-native-android-widget ^0.21.0, TypeScript ~6.0.3.

### Testing
- No mobile test suite exists (0 test files). Verification = `tsc --noEmit`, `expo export:embed`, local Android build, and a manual pass on every screen in both modes (Mel on device). A pure unit for `getAppearance()` defaulting is optional.
- Manual checklist: cold start in each of the 3 modes (no white flash, correct status bar); switch mode in Réglages and come back (live); phone dark-mode toggle with "Comme le téléphone"; an Alert (e.g. delete a habit) themed correctly; both widgets after changing the mode; buttons show black text on orange.

### Previous work to learn from
- Memory/handoff: Prettier in `apps/mobile` picks up the root config **without semicolons** — always pass explicit options; always run the local bundle (`expo export:embed`) before saying "done"; a local Android build (JDK 17 + SDK installed: `prebuild --clean` + `gradlew assembleDebug`) replaces EAS.
- The 2026-07-22 retheme left hardcoded banner colors that later needed tokens (`warningSurface` triad comment in tokens.ts) — after this story, raw hex outside `src/theme/` must stay at 0.
- Story 10.7/10.8 review fixes about widget modal placement in `_layout.tsx` — do not move those screens.

### Project Structure Notes
- New: `src/lib/appearance-prefs.ts`, `src/components/ui/Icon.tsx`, `src/components/settings/AppearanceSection.tsx`.
- Removed: `assets/fonts/SourceSerif4-Variable.ttf`.
- No API / web / Prisma / sync change.

### References
- [Source: planning-artifacts/sprint-change-proposal-2026-09-24.md#4.4 Epics — Story 15.1]
- [Source: planning-artifacts/architecture.md#Frontend Architecture — Mobile — Theme & navigation (v2)]
- [Source: ux-designs/ux-NEXUS-2026-09-24/DESIGN.md#Colors, #Typography, #Elevation & Depth, #Components (Iconography)]
- [Source: ux-designs/ux-NEXUS-2026-09-24/EXPERIENCE.md#Voice and Tone, #Accessibility Floor, #Foundation]
- [Source: ux-designs/ux-NEXUS-2026-09-24/.decision-log.md#DL-V2-9, 11, 12, 21, 23, 25, 26, 27]

## Code Review (3 read-only reviewers: bug hunter, edge cases, acceptance audit — 2026-09-24)

Acceptance audit: 11/13 AC met, AC 6 partial (white native splash), AC 13 = Mel's device walk. No unjustified scope creep.

**Fixed:**
- [x] Widgets with "Comme le téléphone": right after the choice they rendered with RN's stale cached scheme, and never followed the phone's dark mode afterwards → `widgetVariants()` hands Android `{ light, dark }` for 'system' (the launcher picks); no JS scheme read.
- [x] Failed save / quick taps could leave widgets on an old palette → the chosen `pref` is passed to the refreshes; a sequence counter drops stale ones.
- [x] Boot could hang on the splash if WatermelonDB localStorage never answers → `hydrate()` races a 1 s timeout (dark default).
- [x] AC 6: native splash was `#FFFFFF` → `expo-splash-screen` plugin `backgroundColor` / `dark.backgroundColor` `#15181D` (**native: takes effect at the next local build**).
- [x] RestTimerBar: the time/icon row lost `flex: 1`, so "+15 s" / "Passer" were no longer right-aligned → restored.
- [x] HabitRow check was `accentForeground` on the habit's own colour (invisible on dark colours) → `readableInkOn(habit.colour)` (black or white by luminance, in tokens.ts).
- [x] Ingredient search recipe rows lost the spoken "favori" (star is decorative) → row `accessibilityLabel`.
- [x] Dream clarity dots: `accent` as a text glyph on light (2.67:1) → `accentText`; role `radio` + `checked` state (was `button`, selected level never announced).

**Deferred to 15.8 (consistency pass):** ~10 sheet backdrops still use `rgba(0,0,0,0.3/0.4)` instead of `colors.scrim`; `accent` used as text in files 15.1 did not touch (`app/calendar/index.tsx`, `ExercisePickerSheet.tsx`, `RestChoice.tsx`).

**Dismissed:** pencil hints at 14 px instead of ~12 (cosmetic).

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (claude-opus-5-5) — bmad-dev-story, 2026-09-24

### Debug Log References

- `npx tsc --noEmit` → exit 0 (after every task).
- `pnpm expo export:embed --eager --platform android --dev false …` → Android bundled, 3887 modules, exit 0.
- Local Android build: `expo prebuild --platform android --clean` (strings.xml → `expo_system_ui_user_interface_style = automatic`) + `gradlew assembleDebug` → BUILD SUCCESSFUL in 10m 4s, `android/app/build/outputs/apk/debug/app-debug.apk`.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- **Tokens v2** (T1): palette per the story table; `cat*` removed; `accentText`, `series1…5`, `scrim` added; shadows neutralized (shape kept) and a hairline border added where each shadow was (7 cards full border, 3 sheets top border); `displayHero` system font, weight 800; `fontFamily` removed.
- **Module colors** (T2): `CategoryChip` is now neutral (`surfaceOverlay` + `inkSecondary`) and lost its `color` prop — all 9 call sites updated (incl. `GraphEntryDetailSheet`, not in the story list). Selection / progress / charts → `accent`.
- **Deviation — raw hex beyond `cat*`:** the story said "0 raw hex outside the theme"; that count was wrong (the create-story grep had failed). Also fixed, as they broke dark mode or the single-accent rule: `NutritionSummary` macro gauges → `series1/2/3`; `WeightChart` line/points → `accent`, goal line/legend → `success`; graph nodes → `series1` (notes) / `series4` (dreams); `CalendarMonthGrid` selected day and `HabitHeatmap` empty cell (fixed light greys) → `surfaceOverlay`; `EventChip` blue → `accent`; `SetRow` white check → `accentForeground`. Left on purpose: `HabitFormModal` `DEFAULT_COLOUR` (user data) and the camera's black background.
- **Appearance** (T3): `appearance-prefs.ts` (WatermelonDB localStorage, default dark); applied in the root bootstrap before `setIsReady`; `StatusBar` style from the scheme; `SystemUI.setBackgroundColorAsync(surfaceBase)` on scheme change; `app.json` `userInterfaceStyle: automatic` + `expo-system-ui` plugin; `AppearanceSection` at the top of Réglages (radio rows, 48 dp, TalkBack radio state). Also fixed the server-URL input, which had no text color (unreadable in dark).
- **Deviation — `'unspecified'`, not `'auto'`:** the installed RN 0.85.3 Android `AppearanceModule` only maps `"unspecified"` to `MODE_NIGHT_FOLLOW_SYSTEM`; `'auto'` (online docs, newer RN) is not handled and is not in the installed `ColorSchemeName` type.
- **Widgets** (T4): `widget-colors.ts` resolves the stored preference (headless-safe); both widgets receive `colors` as a prop; `refreshCaptureWidget()` added, and Apparence re-renders both widgets. Calendar widget orange text → `accentText`.
- **Font** (T5): `useFonts` gate removed (splash hides on `isReady`); `SourceSerif4` font + its OFL license deleted.
- **Icons** (T6): `Icon.tsx` wraps 21 lucide icons imported by name; `TabIcon` renders through it; tabs active `accentText`, inactive `inkSecondary`. All story emoji replaced, **plus** glyphs the story missed: ⏱ (dropped before the session stopwatch; icon in the rest bar), ▤ scan, ▶/▼ exercise chevrons, ▶/■ hold stopwatch. Kept: ●/○ clarity and effort dots (typographic, colored by text), the `✅` default habit icon (user data). Orphaned styles removed.
- **Voice** (T7): 52 strings rewritten to "tu" (incl. every "Réessayez", "Touchez", "Visez", "Ajoutez"); final grep for vous/votre/vos and "-ez" imperatives is empty.
- **Orange as text** (T8): header tint, tab tint, and 28 orange text lines in touched files → `accentText`; graphic uses (clarity dots, filled favorite star) keep `accent`.
- **Formatting note:** 39 of the touched files were not Prettier-clean at HEAD, so formatting them added ~900 lines of noise. A 3-way merge re-applied only the semantic changes onto HEAD's formatting for 33 files (each verified byte-identical to the formatted version once re-formatted); 6 files keep full formatting because the merge was not exact: `app/profile.tsx`, `app/people/new.tsx`, `app/people/[id].tsx`, `app/dreams/new.tsx`, `src/components/capture/DreamEditModal.tsx`, `src/components/capture/CaptureSheet.tsx` — their diffs include formatting-only changes.
- **Fix after Mel's device test (tabs white in "Sombre"):** (1) `Appearance.setColorScheme()` emits no JS change event on RN 0.85.3 and the following native configuration change can report the stale system scheme, so screens mounted at startup kept the light palette — the preference now lives in `src/store/appearance.store.ts` (Zustand) and `useTheme()` derives the scheme from it (Sombre / Clair ignore the phone; only "Comme le téléphone" reads `useColorScheme()`); the native override is still applied for Alerts/pickers. (2) Navigator chrome (tab/stack headers, scene containers) used React Navigation's light `DefaultTheme` — the root layout now wraps the Stack in expo-router's `ThemeProvider` with a theme built from our tokens.
- **Not verified by me:** the on-device walk of every screen in dark / light / follow-phone, widgets after a mode change, native Alerts themed — needs Mel on the phone with the new APK.

### File List

- apps/mobile/app.json
- apps/mobile/app/(auth)/login.tsx
- apps/mobile/app/(tabs)/_layout.tsx
- apps/mobile/app/(tabs)/capture.tsx
- apps/mobile/app/(tabs)/habits.tsx
- apps/mobile/app/(tabs)/index.tsx
- apps/mobile/app/(tabs)/sante.tsx
- apps/mobile/app/_layout.tsx
- apps/mobile/app/chat.tsx
- apps/mobile/app/dreams/[id].tsx
- apps/mobile/app/dreams/new.tsx
- apps/mobile/app/graph/index.tsx
- apps/mobile/app/habits/[id].tsx
- apps/mobile/app/notes/[id].tsx
- apps/mobile/app/nutrition/barcode-scan.tsx
- apps/mobile/app/nutrition/ingredient-search.tsx
- apps/mobile/app/nutrition/recipe-edit.tsx
- apps/mobile/app/nutrition/recipes.tsx
- apps/mobile/app/people/[id].tsx
- apps/mobile/app/people/index.tsx
- apps/mobile/app/people/new.tsx
- apps/mobile/app/profile.tsx
- apps/mobile/app/search.tsx
- apps/mobile/app/settings/index.tsx
- apps/mobile/app/widget-capture.tsx
- apps/mobile/app/widget-new-event.tsx
- apps/mobile/app/workouts/[id].tsx
- (deleted) apps/mobile/assets/fonts/SourceSerif4-OFL.txt
- (deleted) apps/mobile/assets/fonts/SourceSerif4-Variable.ttf
- apps/mobile/package.json
- apps/mobile/src/components/calendar/CalendarMonthGrid.tsx
- apps/mobile/src/components/calendar/EventFormModal.tsx
- apps/mobile/src/components/capture/CaptureSheet.tsx
- apps/mobile/src/components/capture/DreamEditModal.tsx
- apps/mobile/src/components/capture/NoteEditModal.tsx
- apps/mobile/src/components/capture/VoiceRecorder.tsx
- apps/mobile/src/components/dashboard/GraphPreview.tsx
- apps/mobile/src/components/dashboard/MetricCard.tsx
- apps/mobile/src/components/graph/GraphCanvas.tsx
- apps/mobile/src/components/graph/GraphEntryDetailSheet.tsx
- apps/mobile/src/components/habits/HabitFormModal.tsx
- apps/mobile/src/components/habits/HabitHeatmap.tsx
- apps/mobile/src/components/habits/HabitRow.tsx
- apps/mobile/src/components/health/WeightChart.tsx
- apps/mobile/src/components/health/WeightLogEditModal.tsx
- apps/mobile/src/components/nutrition/ManualEntryForm.tsx
- apps/mobile/src/components/nutrition/MealEntryEditModal.tsx
- apps/mobile/src/components/nutrition/NutritionSummary.tsx
- apps/mobile/src/components/nutrition/NutritionTargetsSheet.tsx
- apps/mobile/src/components/nutrition/QuantitySheet.tsx
- apps/mobile/src/components/people/PersonRow.tsx
- (new) apps/mobile/src/components/settings/AppearanceSection.tsx
- apps/mobile/src/components/ui/CategoryChip.tsx
- apps/mobile/src/components/ui/EventChip.tsx
- (new) apps/mobile/src/components/ui/Icon.tsx
- apps/mobile/src/components/ui/TabIcon.tsx
- apps/mobile/src/components/workouts/ExerciseRow.tsx
- apps/mobile/src/components/workouts/ProgressChart.tsx
- apps/mobile/src/components/workouts/RestTimerBar.tsx
- apps/mobile/src/components/workouts/SetRow.tsx
- apps/mobile/src/components/workouts/TrainingCard.tsx
- apps/mobile/src/components/workouts/WorkoutsSegment.tsx
- (new) apps/mobile/src/lib/appearance-prefs.ts
- (new) apps/mobile/src/store/appearance.store.ts
- apps/mobile/src/theme/tokens.ts
- apps/mobile/src/theme/useTheme.ts
- apps/mobile/src/widgets/calendar-widget/CalendarWidget.tsx
- apps/mobile/src/widgets/calendar-widget/widget-task-handler.tsx
- apps/mobile/src/widgets/capture-widget/CaptureWidget.tsx
- apps/mobile/src/widgets/capture-widget/widget-task-handler.tsx
- (new) apps/mobile/src/widgets/widget-colors.ts
- pnpm-lock.yaml
- _bmad-output/implementation-artifacts/15-1-theme-v2-foundation-tokens-appearance-icons-voice.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

## Change Log

- 2026-09-24 — Story 15.1 implemented: theme v2 tokens, appearance setting (Sombre / Clair / Comme le téléphone), widgets follow it, system font, outline icons, "tu" voice.
- 2026-09-24 — Code review: 8 findings fixed (widgets light/dark variants, dark splash, boot timeout, rest bar layout, habit check contrast, a11y), 2 deferred to 15.8. Status → done.
