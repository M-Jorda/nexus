---
baseline_commit: 68c752dea1ef66f77a79890baeacbd387b3db002
---

# Story 15.5: Santé space — Nutrition · Poids

Status: done

## Story

As Mel,
I want Santé → Nutrition to look and read like the validated key screen (summary, then the two buttons, then my meals with a "+" each and my favourite recipes one tap away) and Santé → Poids to gather my weigh-ins, estimated weight and watch data,
so that my daily nutrition and weight live in one clear place (DL-V2-18, key-screens-1).

**Scope:** restyle and reorder the two sub-tabs of `app/(tabs)/sante.tsx` (15.2 already gave them the v2 shell). No API change. Mobile only.

## Acceptance Criteria

1. **Nutrition order (key-screens-1):** summary card → button row → meals → MES RECETTES → (offline manual-entry form / error banner as today). The old in-content "Nutrition" title row is removed (the space header and sub-tab already say it).
2. **Summary card** (`NutritionSummary`, DESIGN.md → Calorie ring / Macro gauge / cards): `surfaceRaised` card radius 16 + hairline; ring **80 px / stroke 9** (track `surfaceOverlay`, progress `accent`, over goal `danger` + "kcal en trop"), remaining kcal 13/800 in the centre over "restantes"; macro gauges with `series1/2/3` (reuse `src/components/accueil/MacroGauge.tsx`); the "Objectif − Aliments + Exercice = Restant" breakdown line kept (shipped in 7db6318) in `inkSecondary`; "Modifier les objectifs" in `accentText` opens the targets sheet (DL-V2-29). Numbers unchanged (same helpers). Exercise kcal: the estimate day whose `date === today` (same selector as the Accueil Calories tile — shared helper `todayEnergyDay(estimate, today)` in `src/lib/accueil.ts`, used by both).
3. **Button row:** "Ajouter un repas" (primary: `accent` fill, `accentForeground` label) and "Recettes" (secondary: hairline outline, `inkPrimary` label) side by side at **equal width**, radius 12, ≥ 48 dp.
4. **Meal rows (DESIGN.md → Meal row):** meal name bold left; right: kcal `inkSecondary` + a **22 px outlined orange circle "+"** (hit area 48 dp, `accessibilityLabel` "Ajouter au déjeuner" etc.) opening the add-meal flow pre-targeted at that meal; food lines below in 12 px `inkSecondary` "Riz blanc, cuit · 200 g · 260 kcal" (tap = edit, as today); an empty meal shows "—"; hairline under each meal.
5. **MES RECETTES** (DL-V2-18): section title (uppercase group-title style) + up to 5 recipes, favourites first then most recently used (`useRecipes()`), each row "Name · 420 kcal / portion" with a filled star for favourites; tapping a row opens the existing `RecipePortionsSheet` (meal preselected by time of day via `guessMealType()`), which adds N portions to today; "Tout voir" → `/nutrition/recipes`. No recipe → the section shows "Crée une recette pour l'ajouter en un geste." → `/nutrition/recipe-edit`. Needs the PC like the recipes screen: hidden when `pcBaseUrl` is null.
6. **Poids restyle:** goal row (`surfaceOverlay` card "Objectif : 75,0 kg" + "Modifier" `accentText` → `/profile`, "Aucun objectif défini" otherwise), `EnergyCard`, `WeightChart` in a `surfaceRaised` card, the weigh-in form (field + primary "Enregistrer"), then the history as list rows ("70,0 kg" bold + date "jeu. 24 sept." in `inkSecondary`). No in-content "Poids" title.
7. **MONTRE section in Poids** (DL-V2-18 "watch data in Poids, no own tab"): title "MONTRE" + the last 7 days from the energy estimate (rows: short date · "8 432 pas" · "7 h 12" · "+320 kcal", "—" for missing values), then a link "Détails et synchronisation →" (`accentText`) to `/health/activity`, which **stays** as the detail/diagnostic screen (Health Connect status, manual read, "Ouvrir Mi Fitness", 14/30-day lists) — reached from Poids and from Réglages → Santé connectée, never from a tab. The old link "Données de la montre (Health Connect) →" is replaced. Without PC: "Connecte ton PC pour voir les données de ta montre."
8. French number formatting via `frNumber` / `formatKg`; colors via tokens only; `accentText` for orange text; ≥ 48 dp targets; TalkBack labels on "+" buttons, recipe rows, list rows.
9. `tsc` clean; Prettier: `sante.tsx` was **not** Prettier-clean at HEAD → edit by hand, Prettier only on new files; Android bundle OK. JS only.

## Tasks / Subtasks

- [x] T1 — `todayEnergyDay` shared helper (lib/accueil.ts); CaloriesTile + Nutrition use it. (AC 2)
- [x] T2 — `NutritionSummary` v2 (ring 80/9 via `accueil/Ring`, `MacroGauge`, breakdown line, card). (AC 2)
- [x] T3 — Nutrition segment: order, button row, meal rows, "—". (AC 1, 3, 4)
- [x] T4 — `src/components/nutrition/RecipesQuickSection.tsx` + `RecipePortionsSheet` wiring. (AC 5)
- [x] T5 — Poids restyle + `src/components/health/WatchWeekSection.tsx`. (AC 6, 7)
- [x] T6 — Verify. (AC 8, 9)

## Dev Notes

- Sources: key-screens-1 (Santé → Nutrition), DESIGN.md → Components (Buttons, Meal row, List row, Calorie ring, Macro gauge, cards radius 16), EXPERIENCE.md → Surface inventory rows for Nutrition / recipes / targets / weigh-ins / watch data; DL-V2-18/29.
- Existing: `NutritionSummary.tsx` (ring 132/12 + MFP breakdown), `NutritionTargetsSheet`, `ManualEntryForm`, `MealEntryEditModal`, `WeightChart`, `EnergyCard`, `WeightLogEditModal`, `RecipePortionsSheet({ recipe, defaultMealType, onClose, onAdded })`, `useRecipes()`, `guessMealType()` in `src/lib/nutrition.ts`, `formatShortDate` in `src/lib/training-format.ts`.
- `app/health/activity.tsx` stays (deviation from the epic's "standalone screen removed": its sync/diagnostic tools belong to a detail screen, not to Poids; it has no tab — DL-V2-18 satisfied).
- Keep every existing behaviour of sante.tsx (weigh-in add/edit/delete, targets sheet, manual entry offline, error banners, pull-to-refresh).

## Code Review (1 read-only reviewer: bugs + edge cases + AC — 2026-09-24)

Behaviours of sante.tsx checked intact (weigh-in add/edit/delete, targets sheet, offline manual entry, error banners, pull-to-refresh, edit modals); maths unchanged. AC 2, 4, 6, 8 partial before fixes.

**Fixed:**
- [x] Food lines showed "1.5portions" / "200g" (recipe entries use unit `portions`) and TalkBack read "1.5" → `formatQuantity` ("200 g", "1,5 portion", "2 portions").
- [x] Macro gauge track invisible on the `surfaceRaised` summary card → `MacroGauge` takes a `track` color; Nutrition passes `surfaceOverlay`.
- [x] History dates without weekday → `shortDayLabel` ("jeu. 24 sept."); MONTRE column uses `dayAndDate` ("jeu. 24", no wrap on year-old dates).
- [x] "Ajouter au collation" → "Ajouter à la collation".
- [x] The "+" hit area overlapped the first food row → meal header 48 dp high, "+" hit slop horizontal/top only.
- [x] Stray blank line in PoidsSegment.

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (claude-opus-5-5) — bmad-dev-story, 2026-09-24

### Debug Log References

- `tsc` exit 0; Android bundle 3909 modules. JS only.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- `todayEnergyDay(estimate, today)` in `lib/accueil.ts`, used by the Accueil Calories tile **and** Santé → Nutrition (Nutrition used the last estimate element before — same day today, now one selector).
- `NutritionSummary` v2: card radius 16 + hairline, ring 80/9 (`accueil/Ring`), shared `MacroGauge`, one-line equation "Objectif − Aliments + Exercice (montre|séances) = Restant", exercise bonus line, "Modifier les objectifs"; one spoken summary; same maths.
- Nutrition order per key-screens-1: summary → equal-width button row ("Ajouter un repas" primary / "Recettes" secondary, 48 dp) → meals (bold name, kcal + 22 px "+" with 48 dp hit area, food lines "food · qty unit · kcal" 12 px muted with 48 dp tap, "—" when empty, hairline) → **MES RECETTES** (`RecipesQuickSection`: favourites then recent, max 5, tap → `RecipePortionsSheet` with meal by time of day, "Tout voir", empty prompt → recipe-edit; hidden without PC). In-content "Nutrition" title removed.
- Poids: in-content title removed; chart in a `surfaceRaised` card; **MONTRE** section (`WatchWeekSection`: last 7 estimate days — steps, sleep, active kcal from the watch, "—" when missing; "Rien reçu pour le moment." / no-PC copy) placed right after the weigh-in form; "Détails et synchronisation →" to `/health/activity`; history rows bold weight + short date.
- **Deviation from the epic text ("standalone screen removed"):** `/health/activity` stays as the detail/diagnostic screen (Health Connect status, manual read, "Ouvrir Mi Fitness", 14/30-day lists) — reached from Poids and Réglages, no tab (DL-V2-18 satisfied); moving its sync tools into Poids would clutter it.
- `sante.tsx` not Prettier-clean at HEAD → edited by hand; a few new lines exceed 120 like the file's existing ones. Dead styles removed (headerButtons, watchLink, header, headerTitle, headerTotal, groupTitle).
- **Not verified by me:** on device (Mel).

### File List

- apps/mobile/app/(tabs)/sante.tsx
- apps/mobile/src/components/accueil/CaloriesTile.tsx
- (new) apps/mobile/src/components/health/WatchWeekSection.tsx
- apps/mobile/src/components/nutrition/NutritionSummary.tsx
- (new) apps/mobile/src/components/nutrition/RecipesQuickSection.tsx
- apps/mobile/src/lib/accueil.ts
- _bmad-output/implementation-artifacts/15-5-sante-space-nutrition-poids.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

## Change Log

- 2026-09-24 — Story 15.5 implemented: Nutrition per key-screens-1 (summary v2, button row, meal rows, MES RECETTES), Poids restyle + MONTRE section.
- 2026-09-24 — Code review: 6 findings fixed (quantity formatting, gauge track, dates, French preposition, touch overlap, tidy). Status → done.
