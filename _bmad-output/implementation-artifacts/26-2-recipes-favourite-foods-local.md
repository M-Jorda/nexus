# Story 26.2: Recipes and favourite foods

Status: done

Epic 26 (local-first). Engine from Story 26.1.

## Acceptance criteria
1. Recipes (one document with their ingredients), the AI's recipe drafts and favorite foods are mirrored on the
   phone and read/written there without the PC.
2. The computed fields follow the API: per-portion values (rounded to 0.1), the 10-day countdown of a
   non-favorite recipe (hidden once past), favorites first then the latest used; editing counts as a use.
3. Logging a recipe always creates the local meal entry (as the server's) and restarts its countdown; the later
   "last used" wins on the server.
4. A draft turned into a recipe is one local write (a recipe + the draft's delete); the phone can only discard a
   draft (a create from the phone is FORBIDDEN).
5. Favorites are one per name: saved again under another id they update the existing one; removed by id or name.

## Done
- API: `generic-sync.ts` handlers `recipe` (ingredients replaced, later lastUsedAt kept), `recipe_draft` (delete
  only), `favorite_food` (upsert by (user, name), delete by id or name); snapshot tables `recipe` (the list's purge
  of expired recipes applies), `recipe_draft`, `favorite_food`. Tests: 3 more in `sync-generic.test.ts` (9).
- Phone: WatermelonDB v9 (`recipes`, `recipe_drafts`, `favorite_foods`), three engine specs (favorites matched
  by name), `offline/recipes-repo.ts`; `useRecipes`, `useFavoriteFoods` and the drafts of `useMemoire` local
  (no longer disabled without the PC); `api/recipes.api.ts`, `api/favorite-foods.api.ts` and the drafts client
  removed (unused).
- Checks: full API suite 587/587, live counts unchanged; tsc + local Android bundle OK; API redeployed.
- Upgrade: the local recipes are empty until the first pull after the update (they were PC-only before).
