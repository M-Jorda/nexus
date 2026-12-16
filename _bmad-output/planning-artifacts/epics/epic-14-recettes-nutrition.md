# Epic 14: Recettes (nutrition)

Added 2026-09-24 at Mel's request (choices in chat: a recipe is deleted after 10 days without use unless favorite; added to a meal by portions).

## Story 14.1: Recipes — create, favorite, reuse when adding a meal

As Mel, I want to create recipes from ingredients and add N portions of one to a meal, keeping my favorites, so that repeated meals take one tap.

**Acceptance Criteria:**

**Given** a recipe (name, portions, ingredients with grams and values per 100 g from the ingredient search), **Then** its per-portion values are computed and it can be edited, favorited or deleted.

**Given** "Ajouter un repas", **Then** my recipes are listed first (filtered by the search) and N portions can be added to a meal; the entry is a normal meal entry.

**Given** a non-favorite recipe unused for 10 days, **Then** it is deleted; a favorite stays until unfavorited (unfavoriting restarts the 10 days).
