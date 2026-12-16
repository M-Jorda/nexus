# Story 14.1: Recipes — create, favorite, reuse when adding a meal

Status: done

## Decisions

- API: Recipe + RecipeIngredient (migration 20260924130000_recipes); POST /recipes/:id/log creates a normal MealEntry (food = recipe name, quantity = portions, unit portion(s)) and restarts the countdown; expiry = non-favorite with lastUsedAt older than 10 days, purged when the list is read (no scheduler). Editing counts as a use; unfavoriting restarts the 10 days.
- Mobile only for now (Santé → Nutrition → Recettes; Ajouter un repas → MES RECETTES). Web: not yet — to fold into the BMAD navigation redo (session-handoff TODO).
- Online only (recipes live on the PC, like the ingredient search).
- Also in this batch (Mel's request): "Ouvrir Mi Fitness" on the Données santé screen (expo-intent-launcher + a <queries> config plugin). NEXUS cannot make Mi Fitness sync the watch — Android gives apps no way to trigger another app's sync and Mi Fitness has no API; opening it is what triggers its watch sync. The durable fix is on the phone: autostart + no battery restriction for Mi Fitness (told to Mel).

## File List

- apps/api: prisma schema + migration, schemas/recipe-schema.ts, services/recipe-service.ts, routes/recipes/index.ts, app.ts, tests/integration/routes/recipes.test.ts (5 tests)
- packages/types/src/api.ts (Recipe, RecipeIngredient, SaveRecipeRequest, LogRecipeRequest)
- apps/mobile: src/api/recipes.api.ts, src/hooks/useRecipes.ts, app/nutrition/recipes.tsx, app/nutrition/recipe-edit.tsx, src/components/nutrition/{RecipePortionsSheet,IngredientPickerSheet}.tsx, app/nutrition/ingredient-search.tsx, app/(tabs)/sante.tsx, app/_layout.tsx
- apps/mobile: plugins/with-watch-app-queries.js, app.json, package.json (expo-intent-launcher), app/health/activity.tsx

## Code Review (1 read-only reviewer: bugs + security + edge cases — 2026-09-24, after Epic 15)

Security verified: every query scoped by userId, another user's id → 404, Zod `.strict()` / `.finite()`, cascade User → Recipe → RecipeIngredient, logged meals kept as snapshots.

**Fixed:**
- [x] Logging a recipe was not retry-safe (lost reply + second tap = meal logged twice) → `idempotencyKey` accepted by `logRecipeSchema` and passed to `createEntry` (same ledger as meal entries); the portions sheet sends a new key per opening.
- [x] Recipe deleted between the ownership check and the write → 500 → favorite / delete / last-use bump are `updateMany` / `deleteMany` scoped by `{ id, userId }` (404 when nothing matched); the full update maps Prisma P2025 to `RECIPE_NOT_FOUND`.
- [x] Logging bypassed the meal-entry ceiling (up to ~1e10 kcal) → computed values checked against 20 000 per nutrient (`RECIPE_ENTRY_TOO_LARGE`, 400).
- [x] Double rounding (3 × 33.3 = 99.9 for a whole 100 kcal recipe) → values from the raw totals × portions / recipe portions, rounded once.
- [x] An expired, not-yet-purged recipe could be logged / favorited / edited back to life by id → `findOwned` excludes non-favorites past 10 days.
- [x] Mobile: editing a deleted / purged / still-loading recipe showed an empty form → loading / "Recette introuvable" state; grams taken on each keystroke (not only on end-editing) and capped at 20 000 g client-side.
- [x] Tests: 5 → 8 (single-rounding + idempotent retry = one entry, ceiling 400, other user's and expired recipe 404 on log / favorite). Run on `nexus_test`; live DB row counts identical before/after.

**Not done (cosmetic):** optimistic favorite star in the recipes list.

API container rebuilt (`docker compose … up -d --build api`), healthy.
