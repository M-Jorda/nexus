# Story 31.4: Quests and the weekly boss

Status: review

Requirements: `../planning-artifacts/epics/epic-31-the-journey-xp-levels-adventure.md` — "Foundations" and "Story 31.4".
Builds on 31.1–31.3 (`31-1-*.md`, `31-2-*.md`, `31-3-*.md`). The adventure (31.5) is NOT part of this story.

## Tasks

- [x] Pure rules in `packages/types/src/xp-quest.ts`: kinds (sessions, lessons, habit — closed list, nothing on volume, weight or calories), proposals (diversity, pace cap, planning ceiling, Repos days), week boundaries Monday–Sunday, progress derivation, bonus per goal, majority ring, idempotent resolution, boss.
- [x] Entity `WeeklyQuest` through every sync layer: Prisma model + hand-written migration (NOT applied), `@nexus/types`, API sync schema / generic-sync (`applyWeeklyQuest`) / snapshot / sync-service, account deletion (cascade) + test, offline v37 (`weekly_quests`) + migration + model + local-tables + local-sync (natural key `week_start`) + database + hydration (generic).
- [x] Phone: `xp-quest-repo.ts` (`readQuestView`, `acceptQuest`, `ignoreQuest`, `resolveQuests`), scanner wiring in `xp-repo.ts`.
- [x] UI: "La quête de la semaine" section on `voyageur.tsx` (goals, bars, accept / accept all / ignore, boss, last result), one line on the Accueil tile, "La quête de la semaine" block on the rules screen from constants; i18n fr/en/es.
- [x] Tests: `apps/api/src/lib/xp-quest.test.ts` (23), integration test for the entity, `delete-account` test.
- [x] README "Le voyageur" line extended.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`).

### Decisions

- **Proposals on the phone, pure** (`proposeQuests`): candidates are one session goal (target <= sessions the calendar plans from today, counted with what is already done), one lesson goal, and one goal per habit (steadiest first). Each target = `floor(pace x 1.2)` over the 4 weeks before the week, floor 1 so the goal stays possible, capped by the planning (planned sessions; free days left; a habit's `timesPerWeek`) and 7. A kind with no activity in the last 4 weeks (lessons, habits) is not proposed; sessions need at least one planned. A goal already reached when proposed (mid-week) is dropped. Selection is greedy: a ring not yet used, then a kind not yet used, then priority. Repos days are never counted as free days (never a failure); the habit goal is Terre like the XP table, so two Terre goals can appear when nothing else exists.
- **Accept / ignore**: Mel accepts one goal at a time or "all"; accepted goals are stored in ONE `WeeklyQuest` per week (never replaced once stored; 0 goals writes nothing). "Ignore" is a device-local flag (`xp.questIgnored` = the Monday, not synced): the proposals do not come back that week. The proposals show on any day of the current week while none exists.
- **Entity**: `WeeklyQuest` (id, weekStart Monday, goals JSON, status open|done|failed, bonusXp, resolvedAt, timestamps), unique `(userId, weekStart)`. API: weekStart must be a Monday, 1..3 goals of the closed kinds, a second id for the same week replaces the first, a resolved week is never put back to `open` by a late stale push. Progress is never stored.
- **Progress derived**: sessions and lessons = ledger events (`workout`, `lesson`) by day, habits = distinct completed `habit_logs` days, within Monday–Sunday. Progress follows the scanner (it runs after a session, a sync, foreground).
- **Result**: the scanner calls `resolveQuests` at the end of a pass. An `open` quest whose Sunday is behind is resolved once: status `done` when every accepted goal was reached, `failed` otherwise; bonus = 40 x goals reached (partial weeks still pay their reached goals), written as ONE `XpEvent` source `quest`, sourceId = the Monday, day = the Monday after, ring = majority of reached goals (tie -> Terre), proof `declared`, `bonusPct` 0. An event already in the ledger (alive) is never touched (`questEventAmount`: no second payment, no cut); a pending tombstone of it is revived. `quest` is deliberately NOT in `XP_BASE` / `XP_SOURCES` (so `eventRaw` treats it as fixed and the rules listing is unchanged): the scanner keeps it out of the cap groups and the day totals, and `readTraveller` keeps it out of the streak, the Renaissance actions and the weekly regularity (a bonus is not a day's activity). `XP_RULES_VERSION` unchanged (2).
- **Messages**: done -> "Quête réussie · +120 XP bonus"; partial -> "Quête partielle · +80 XP bonus · rien n’est perdu"; none reached -> "Quête manquée — rien n’est perdu" (the spec's wording for a failed week; the partial wording is my choice, since a partial week does pay). Shown on the screen (last week) and as the gain line "+120 · Bonus de quête · Terre · déclarée".
- **Boss**: the active battle with the nearest deadline; none active -> a battle won this week (so its `reward` can be shown); else the hardest accepted goal (largest target, then sessions > habit > lessons); else none. Health = 100 - 100 x (steps done + 1 x goals reached) / (steps total + 1 x goals accepted), rounded, bounded 0..100 (a goal weighs one step: `BOSS_GOAL_WEIGHT`); a won battle is 0. Days left = deadline minus today ("il reste N jours", 0 = last day, negative = "Duel terminé"). The boss pays nothing (`BOSS_EXTRA_XP = 0`, shown on screen): the battle won already pays 200 XP (31.2).
- Hook for the coach's weekly review: `acceptQuest(weekStart, goals)` takes any goals; nothing built for it.
- Resolution is by the phone that scans first; two phones writing the same week converge on the same key (the API keeps one row per week and one `quest` event per week).

### Sync-guard checklist applied by hand

Prisma model + migration SQL `20261209140000_weekly_quest` (unique `(userId, weekStart)`, cascade on user) · `User` relation · `@nexus/types` entity, `SyncOperation.entityType`, `SyncSnapshotTable`, `SyncSnapshot.weekly_quest` · API `syncOperationSchema` enum, `SNAPSHOT_TABLES`, `GENERIC_ENTITY_TYPES`, `applyWeeklyQuest` (Zod, owner check, delete, same-week replace), `buildSnapshot`, `sync-service` switch · account deletion (cascade; asserted in `delete-account.test.ts`) · offline `LOCAL_TABLES_V37`, schema v37, migration step, `WeeklyQuestModel`, `database.ts`, `local-sync.ts` (`LocalTable`, TABLES entry, natural key `week_start`) · hydration (`hydrateLocal` covers every TABLES entry) · query key `['xp']` already refreshed on sync. No restore script change (nightly dump covers every table).

### Review fixes

1. **Adding goals**: `acceptQuest` now ADDS to the week's open quest (`mergeGoals`: dedupe by kind + habit via `goalKey`, at most 3, an existing goal keeps its target); a resolved quest is never touched. The screen keeps proposing the goals not yet accepted (`QuestView.proposals` is filtered, shown while the open quest holds fewer than 3 goals and the week is not ignored); "Tout accepter" stays.
2. **Repos honoured**: `goalProgress` / `summarizeQuest` / `resolveQuest` take an optional `QuestRest` (Repos days + sessions the calendar planned). Sessions: target minus the planned sessions that fall on a Repos day; lessons and habits: target <= the 7 minus the Repos days of the week. The effective target can reach 0 (a week of Repos asks nothing, the goal then counts as reached, bar full; accepted as the literal reading). The phone passes it both for the displayed progress and for the resolution (`weekRest`).
3. **No double count of today** in `proposeQuests`: a planned session, a lesson or a habit already done today no longer leaves today as a day still to do (tested mid-week).
4. **Resolution from the Tuesday after the week** (`isQuestResolvable`, `QUEST_RESOLVE_AFTER_DAYS = 2`); `quest.pending` now says "mardi matin" (fr/en/es). The bonus event stays dated the Monday after.
5. `QuestView.ignored`; the screen shows "Quête ignorée cette semaine." when ignored and no quest was accepted.
6. **API**: `applyWeeklyQuest` ignores another id's resolved quest with a lower `bonusXp` (the largest is kept; equal or larger replaces) and still never puts a resolved week back to open; `applyXpEvent` ignores a `quest` event (other id or same id) when a row with a larger amount exists for the same week. Integration tests added for both.

Checks after the fixes: typecheck passes; `xp-quest` (28), `xp-rules` (34), `xp-streak` (35) and the two integration files (`sync-generic-voie` 8, `delete-account` 1) pass; lint only has the two pre-existing findings. Still not run on a device.

### Not verified

- Nothing ran on a device: WatermelonDB migration 36 -> 37, the screen, the tile line, `resolveQuests` inside the scanner and the scanner exemption are checked by typecheck and lint only (the mobile has no automated tests; the rules are tested as pure functions).
- The migration SQL was written by hand and not applied to the real database; the integration tests ran on the `_test` database (which has it).
- An action ticked late (after the week was resolved) does not change a resolved quest.
- Progress for sessions/lessons waits for the scanner, so it can lag a moment behind a session just finished.
- `pnpm lint`: only the pre-existing `energy-service.ts` `DAY_MS` error and `note-sort.ts` warning; `check-ui-rules.mjs` passes when run alone. `sync-guard` not run (checklist applied by hand). API and migration must be deployed before the app (deferred to the end of epic 31).

### File List

- `packages/types/src/`: `xp-quest.ts` (new), `entities.ts`, `sync.ts`, `index.ts`
- `apps/api/`: `prisma/schema.prisma`, `prisma/migrations/20261209140000_weekly_quest/` (new), `src/schemas/sync-schema.ts`, `src/services/generic-sync.ts`, `src/services/sync-service.ts`, `src/lib/xp-quest.test.ts` (new), `tests/integration/routes/sync-generic-voie.test.ts`, `tests/integration/routes/delete-account.test.ts`
- `apps/mobile/`: `app/voyageur.tsx`, `app/xp-rules.tsx`, `src/offline/{xp-quest-repo.ts (new),xp-repo,schema,migrations,local-tables,local-sync,database}.ts`, `src/offline/models/WeeklyQuestModel.ts` (new), `src/hooks/useQuest.ts` (new), `src/components/accueil/VoyageurTile.tsx`, `src/i18n/{fr,en,es}/voyageur.ts`
- `README.md`
