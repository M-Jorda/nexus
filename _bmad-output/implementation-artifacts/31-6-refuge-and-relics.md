# Story 31.6: The place that grows and relics

Status: review

Requirements: `../planning-artifacts/epics/epic-31-the-journey-xp-levels-adventure.md` — "Story 31.6".
Builds on 31.1–31.5. Items and equipment (31.7) are NOT part of this story.

## Tasks

- [x] Pure rules in `packages/types/src/xp-refuge.ts`: 5 buildings (one per ring, 4 stages each at ring level 1 / 4 / 8 / 14), `refugeState`, 21 relics (`RELICS`), `relicsAsOf` (day each was first earned, from the ledger and the streak walk), `raiseRelicMark`.
- [x] Phone: `readTraveller` returns `refuge` and `relics` (`xp-repo.ts`); local high-water marks `xp.relicsMark` (relics) and `xp.refugeMark` (ring levels), not synced, only raised.
- [x] UI on `voyageur.tsx`: "Le refuge" card (name, level, stage, what it changed, next stage) and "Les reliques" card (newest first, with date); i18n fr/en/es.
- [x] Tests: `apps/api/src/lib/xp-refuge.test.ts` (17).
- [x] README "Le voyageur" line extended.

## Dev Agent Record

### Decisions

- **No new synced entity.** Buildings are a function of the ring levels; relics are derived from the ledger on each read, like the map. "Never lost" is met by a local mark (relic id → earliest day), the same pattern as `xp.adventureMark`. Consequence: a relic earned on one phone is re-derived from the synced ledger on another, but a relic whose source was deleted before the second phone read it is not there.
- **Relics** (starting values): first step; global level 5/10/15/20/25; each ring at level 5; best streak 7/30/100; battles won 1/3; distinct sessions 10/50/100; distinct lessons 25/100. Nothing about weight, kilos, calories or volume of eating; no XP.
- **Counts are things done**: sessions, lessons and battles are counted whatever XP the daily cap left them (a row at 0 XP still counts), like the map's battles.
- **Buildings**: the level shown is the ring's level, never lower than the highest seen on this phone (`xp.refugeMark`); the stage (name + line) changes at ring levels 1, 4, 8, 14. Names and lines are French in the rules' table; the screen labels are translated fr/en/es, the building and relic texts are not (stated limit, same as before for the region table fallback).
- "Premier mois sans manquer un dimanche" (the epic's example) is not a relic here: it needs weekly regularity per ring, which is not in the ledger rows. Candidate for a later pass.

### Checks

`pnpm typecheck` passes; `xp-refuge` (17) passes; `pnpm lint`: only the two pre-existing findings. `@nexus/types` `dist` rebuilt (ignored by git) so the API tests see the new module.

### Not verified

- Nothing ran on a device (screen, local storage mark). No data model change, so no migration and no sync-guard run.
