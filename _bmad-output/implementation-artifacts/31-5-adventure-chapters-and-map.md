# Story 31.5: The adventure — chapters and the map

Status: review

Requirements: `../planning-artifacts/epics/epic-31-the-journey-xp-levels-adventure.md` — "Foundations" and "Story 31.5".
Builds on 31.1–31.4 (`31-1-*.md` … `31-4-*.md`). Items and equipment (31.7) and the refuge (31.6) are NOT part of this story.

## Tasks

- [x] Pure rules in `packages/types/src/xp-adventure.ts`: the map (8 regions), unlock by level / streak / battles won, next region and what is missing, the day a region was reached (from the ledger), region lines merged into the gains list; the chapter (facts builder, prompt, `validateChapter`, French template, due week, decision, idempotence).
- [x] Entity `Chapter` through every sync layer: Prisma model + hand-written migration (NOT applied), `@nexus/types`, API sync schema / generic-sync (`applyChapter`) / snapshot / sync-service, account deletion (cascade) + test, offline v38 (`chapters`) + migration + model + local-tables + local-sync (natural key `week_start`) + database.
- [x] Phone: `chapter-repo.ts` (`writeChapterIfDue`, `readChapters`), `ai/chapter-here.ts` (Gemini direct call, same path as the coach's weekly text), `readChapterBasis` + `adventure` in `readTraveller` (`xp-repo.ts`), `questOutcomeOfWeek` (`xp-quest-repo.ts`), scanner hook, `useChapters`.
- [x] UI on `voyageur.tsx`: "La carte" (here / next with what it asks and what is missing / reached / locked), "Le journal des chapitres" (newest first, expand in place), a region line in the gains list; i18n fr/en/es (region names and descriptions through `L()`).
- [x] Tests: `apps/api/src/lib/xp-adventure.test.ts` (24), integration test for `Chapter` sync (+ stale replay, second id, validation, owner), `delete-account` test.
- [x] README "Le voyageur" line extended.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`).

### Decisions

- **The map**: 8 regions in a fixed order — Le Seuil (level 1), La Plaine des Premiers Pas (3), La Lisière (5 + 7-day streak), Les Collines du Vent (8), Le Gué des Deux Rives (12 + 1 battle won), Les Hauts Plateaux (16 + 21-day streak), La Citadelle de Pierre (20 + 2 battles won), Le Sommet Calme (25 + 30-day streak). Only a level, a streak length or battles won are ever asked. A region is reached only when the one before it is (a prefix of the list), so the map reads as a road. The streak ask uses the BEST streak so far (a streak that broke later keeps the region: nothing is lost). Everything is derived from the ledger on each read; no table, no XP, `XP_RULES_VERSION` unchanged (2). Names and descriptions: the rules' table is the French fallback, the screen reads `L().voyageur.adventure.regions[id]`.
- **"Reaching a region is an event"**: `adventureAsOf(input, until)` finds the first day each level was reached (walking the ledger by `day`), the first day each streak length was reached (`streakWalk`, same rules as `streakState`: tested for agreement) and the day of the Nth battle won; a region's day is the latest of its asks, never before the previous region's. `withRegionLines` puts that line ("Région atteinte : …") in the gains list before the first gain of that day or older; only regions reached on or after the oldest gain shown appear there (the rest stay on the map). Caveat: the level day comes from the event's `day`, whereas the level-up sentence is ordered by write time — a gain backfilled for an older day can make the two differ by a day.
- **Chapter facts**: counts only — sessions, lessons, battle steps, battles won, quest goals and reached (none/done/partial/missed), day streak at the end of the week, Repos days (`restWeek` from 4 days), level and region at the end of the week, the region newly reached during the week. No name, no e-mail, no body data and no battle titles go to Gemini. The coach's weekly call sends the first name through `personalize`; the chapter call sends none (third person, "le voyageur"), and does not use `inAppLanguage` (its `aiCare` suffix talks about kcal and weight, which would bring numbers and body talk into the prompt); only "en français" is replaced by the app's language.
- **When**: from Sunday 18:00 (local) for that week; any later launch before the next Sunday evening for the last finished week; never older weeks (no backfill). A week with nothing in it (no session, lesson, battle step, quest goal, Repos day, new region) is not written. The scanner (after resolving quests: after a sync, on foreground, after a session) calls `writeChapterIfDue()` in the background, never awaited. One run at a time (module-level promise), idempotent per week (`chapterToWrite`, a tombstoned chapter counts, existence is checked again after the Gemini call).
- **Gemini unreachable**: no network / no key / an error → "wait" (try again at most every 30 minutes) until 2 days after the week ended (Tuesday, like the quest), then the template is written. An answer that is empty, too short (< 40) or too long (> 700), has a number not in the facts (digits, or French number words two..cent) or says anything about weight, kilos, calories, diets, eating less, fatigue or exhaustion → the template at once (`chapterDecision`). A written chapter is never rewritten. The numbers check is done on digits and French words; in en/es only the digits and the forbidden words in French are checked (a stated limit).
- **Template**: pure, deterministic (3 variants chosen by the week's number), French; uses only numbers of the facts, so it always passes `validateChapter` (tested). Repos week = "un camp", a quiet week = "rien n’est perdu".
- **Entity `Chapter`**: id, userId, weekStart (Monday), text, origin `gemini|template`, regionId, facts JSON, timestamps; unique (userId, weekStart). API: weekStart must be a Monday, text 1..2000, a second id for a week that already has one is ignored (first stays), delete owner-checked; a stale replay of the same id is ignored by the generic `isStale` check on `clientTimestamp`. On the phone the natural key `week_start` skips a chapter pulled from another phone for the same week.
- **Journal**: newest first, the newest open by default, the others show two lines and open in place on tap; origin shown ("écrit par Gemini" / "écrit sans IA").
- The "queue" of Epic 28: the coach's weekly text on the phone is a direct `geminiJson` call guarded by connectivity and the key (`ai/coach-here.ts`); the chapter mirrors that path (nothing new on the PC, no BullMQ job).

### Review fixes

1. **Region names are facts**: `validateChapter` strips `regionName` / `newRegionName` before reading numbers ("Deux Rives", "Premiers Pas"). "neuf" is no longer read as 9 (it is as often "new"; a spoken "neuf" is therefore not caught, a stated limit). Compounds (dix-sept, vingt-et-un, quatre-vingt-dix) are ONE number. Tested with region `gue` (Gemini text and template) and the template for EVERY region, several weeks and fact shapes. The template's "qu'une étape" became "qu'une marche" (it would have announced a step at 0).
2. **Anti-invention**: months, weekdays, `%` and "pour cent" are rejected; a counter at 0 (séances, leçons, étapes, duels, jours de repos) may not be announced with un/une/premier/première/zéro, one word allowed between ("une seule séance").
3. **Health filter widened**: épuis*, fatigu*, à bout, affam*, faim, minc*, affin*, ventre creux, priver/privation, sauter un repas, malgré…, jeûne/jeûner — "jeune" passes (tested). The chapter is generated in French whatever the app's language (`ai/chapter-here.ts` no longer swaps the language), so the French filters always apply; the UI around it stays in `L()`.
4. **Empty ledger**: `reachedDays` is empty when no gain exists on or before `until` (Le Seuil stays the current region without an event). A week with nothing is never written; the screen already shows the empty message.
5. **Level only goes up**: regions use the largest key of `levelFirstDays`, and `adventureAsOf(input, until, floor?)` takes a high-water mark. The ledger alone cannot know a deleted source's level, so the phone keeps the mark (`xp.adventureMark` in local storage, not synced, only raised) and passes it from `readTraveller`; a region reached but with no known day any more is kept on the map and not announced again. Without a mark the map stays purely derived.
6. **Chapter streak**: `streakAtEndOfDay(input, day, over)`; once the week is over (today after Sunday) an empty Sunday reads as broken (a Repos Sunday stays frozen); on Sunday evening itself the grace stays.
7. **Empty week memo**: a week found empty sets the same 30-minute `waitUntil` as a "wait", so scans no longer re-read the ledger.

Checks after the fixes: typecheck passes; `xp-adventure` (31), `xp-quest` (28), `xp-rules` (34), `xp-streak` (35), integration `sync-generic-voie` (9) and `delete-account` (1) pass.

### Sync-guard checklist applied by hand

Prisma model + migration SQL `20261209150000_chapter` (unique `(userId, weekStart)`, cascade on user) · `User` relation · `@nexus/types` entity `Chapter`, `SyncOperation.entityType`, `SyncSnapshotTable`, `SyncSnapshot.chapter` · API `syncOperationSchema` enum, `SNAPSHOT_TABLES`, `GENERIC_ENTITY_TYPES`, `applyChapter` (Zod, owner check, delete, same-week ignore), `buildSnapshot`, `sync-service` switch · account deletion (cascade; asserted in `delete-account.test.ts`) · offline `LOCAL_TABLES_V38`, schema v38, migration step, `ChapterModel`, `database.ts`, `local-sync.ts` (`LocalTable`, TABLES entry, natural key `week_start`) · hydration (`hydrateLocal` covers every TABLES entry) · query key `['xp']` already refreshed on sync. No restore script change.

### Checks

`pnpm typecheck` passes; `xp-adventure` (31), `xp-quest` (28), `xp-rules` (34), `xp-streak` (35) pass; integration `sync-generic-voie` (9) and `delete-account` (1) pass on the `_test` database; `pnpm lint`: only the two pre-existing findings (`energy-service.ts` `DAY_MS` error, `note-sort.ts` warning); `check-ui-rules.mjs` passes when run alone. `sync-guard` not run.

### Not verified

- Nothing ran on a device: WatermelonDB migration 37 -> 38, the screen, the scanner hook and the real Gemini call (checked by typecheck and lint only; the mobile has no automated tests — the rules are tested as pure functions, the repo orchestration is not).
- The migration SQL was written by hand and not applied to the real database; the integration tests ran on the `_test` database (which has it). API and migration must be deployed before the app (deferred to the end of epic 31).
- The quality of Gemini's text (tone, length) is untested; the guard rails (facts only, validation, template) are.
- Streak-based regions walk the whole day history on each read of the traveller (a few hundred iterations); fine for now, not measured on a phone.
- 31.7 may later add the equipped items to the facts; nothing is built for it.

### File List

- `packages/types/src/`: `xp-adventure.ts` (new), `entities.ts`, `sync.ts`, `index.ts`
- `apps/api/`: `prisma/schema.prisma`, `prisma/migrations/20261209150000_chapter/` (new), `src/schemas/sync-schema.ts`, `src/services/generic-sync.ts`, `src/services/sync-service.ts`, `src/lib/xp-adventure.test.ts` (new), `tests/integration/routes/sync-generic-voie.test.ts`, `tests/integration/routes/delete-account.test.ts`
- `apps/mobile/`: `app/voyageur.tsx`, `src/offline/{chapter-repo.ts (new),xp-repo,xp-quest-repo,schema,migrations,local-tables,local-sync,database}.ts`, `src/offline/models/ChapterModel.ts` (new), `src/ai/chapter-here.ts` (new), `src/hooks/useChapters.ts` (new), `src/i18n/{fr,en,es}/voyageur.ts`
- `README.md`
