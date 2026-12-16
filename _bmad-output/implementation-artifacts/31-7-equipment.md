# Story 31.7: Equipment

Status: review

Requirements: `../planning-artifacts/epics/epic-31-the-journey-xp-levels-adventure.md` — "Story 31.7".
Builds on 31.1–31.6 (ledger, streak/Repos/Renaissance, map, chapters, relics). The forge (31.8) is NOT part of this story.

## Tasks

- [x] Pure rules in `packages/types/src/xp-equipment.ts`: 5 slots (one per ring), 4 rarities, a catalogue of 11 milestone items plus one trophy per battle won, `ownedItemsAsOf` (no random drop), `raiseEquipmentMark`, `lockedItems`, `recentlyGained`, `wornFrom` / `planEquip` (equip, swap, take off), `sharpness`, `comfortOf`, the week's intention (`intentionOf`).
- [x] Worn items and the week's intention are two new ledger marks (`equip`, `intent`) in `xp-streak.ts` (`XP_MARK_SOURCES`), synced like Repos and Renaissance — no new table.
- [x] Comfort wired: Sablier (+1 Repos day a month) and Plume de phénix (Renaissance every 10 days) through optional `restPerMonth` / `rebirthCooldownDays` on `StreakInput` (and on `effectiveRestDays`, `restQuota`, `restDaysToStart`); Atlas du lettré (map one level earlier) on the displayed map.
- [x] Chapter (31.5): `ChapterFacts` / `ChapterBasis` carry `gear` and `intention` (fixed item names), told in the prompt and the fallback text.
- [x] Phone: `readTraveller` returns `equipment`; `equipItem` and `setIntention` in `xp-repo.ts`; local marks `xp.equipmentMark` (items) and `xp.sharpMark` (sharpening level), not synced, only raised.
- [x] UI on `voyageur.tsx`: "Équipement" (five slots, worn item, rarity, sharpening, effect or title, wear / take off), owned items, items to earn with what earns them, "Intention de la semaine"; a "gained" sentence for two days; i18n fr/en/es.
- [x] Tests: `apps/api/src/lib/xp-equipment.test.ts` (37).
- [x] README "Le voyageur" line extended.

## Dev Agent Record

### Decisions

- **No new table, no migration.** Owned items are derived (ledger + the won battles) and kept by a local mark; what is worn is an `equip` mark (amount 0, `sourceId = slot:itemId`, `day` = the day it was put on, latest `updatedAt` wins per slot), the intention an `intent` mark (`sourceId = weekStart:itemId`). They ride the existing `xp_event` sync: the API only checks `source` as a string, so nothing changes there. Every reader already skips marks through `isMarkSource`.
- **Catalogue** (starting values): weapon — Lame du premier combat (common, 1 battle won), Lame des trois duels (rare, 3); shield — Bouclier du septième jour (rare, 4 weeks in a row with 5 active days), Bouclier des cent jours (legendary, 100-day streak); grimoire — Grimoire des 25 leçons (common), Atlas du lettré (epic, 100 lessons, effect: map one level earlier); cloak — Cape du voyageur (common, 10 people or sources), Plume de phénix (rare, 30, effect: Renaissance every 10 days); amulet — Cendre de la première retraite (rare, first retreat), Sablier (common, Vide level 5, effect: +1 Repos day a month), Amulette du camp (common, a month's full Repos quota — cosmetic, never a penalty), Braise de l'année (legendary, 12 retreats). A battle won also gives a rare weapon "Trophée : <battle>" with Mel's `reward`. Titles for items with no effect.
- **Carte** of the epic is the Atlas du lettré (grimoire slot); Sablier and Plume are in the amulet and cloak slots, so wearing one means not wearing another item of the slot: comfort is a choice.
- **Comfort needs no streak to be worked out** (no comfort item depends on it), so `comfortFor` derives ownership without the streak, then the streak is built with the result. The map bonus changes only the state shown, never the progress mark.
- **Sharpening**: from the day the item was put on, one level per 2 regular weeks of its ring (3 active days in the week; a Repos day counts in every ring), level 1 to 10; the highest level reached is kept (`xp.sharpMark`), so an item put away keeps it. Putting an item back restarts the count of weeks but never lowers the level.
- **Chapter privacy**: a trophy is told as "un trophée de duel", never with Mel's battle title or reward; names holding a number ("Grimoire des 25 leçons") are added to the numbers the facts allow.
- **File name**: `xp-equipment.ts` (like `xp-refuge.ts`) rather than `equipment.ts`.
- **"Gained" sentence**: derived from the day (shown for two days), nothing stored.

### Review fixes

- **Chapter basis**: `readChapterBasis` now quotes the intention of the told week (`intentionOf(..., weekStart, owned)`) and the gear worn by that week's end (`equip` marks with `day <= weekEnd`), not the current week's.
- **Sablier is not retroactive**: the +1 quota applies only when a Repos is taken (`restDaysToStart`, `restQuota`). Past days (`effectiveRestDays`, `streakState`, `streakWalk`, `rebirthStatus`) accept every mark up to `REST_DAYS_PER_MONTH + REST_DAYS_BONUS_MAX`; `StreakInput.restPerMonth` was removed. Taking the Sablier off no longer breaks a streak.
- **Sharpness `nextIn`**: `max(1, level * SHARPEN_EVERY_WEEKS - regularWeeks)`, correct when the level comes from the saved floor.

### Not done

- **The intention steers the week's quest (31.4)** (Mel said yes, follow-up): see Review follow-up below.
- No device run.

### Checks

`pnpm typecheck` passes; `xp-equipment` (37) plus the other XP rule tests pass; `pnpm lint`: only the two pre-existing findings (energy-service.ts, note-sort.ts). `@nexus/types` `dist` rebuilt (ignored by git).

### sync-guard

No Prisma model, mobile table or synced entity type changed: two new `source` values in an existing synced entity (`xp_event`). Running `sync-guard` is optional; worth a glance at "marks are skipped by every reader".

### Review follow-up: the intention orients the quest

- `proposeQuests` takes an optional `focusRing` (`xp-quest.ts`); the first goal proposed is in that ring when a goal of that ring is possible. Same budget (3), same pace cap (+20 %), same planning ceiling, same "accepted or ignored, never imposed": the set of goals is unchanged when possible, only the order and the first pick lean. The other picks still spread over rings and kinds.
- Ring to goal kinds (`QUEST_RING_KINDS`): Terre gives sessions or a habit, Eau gives lessons. **Feu, Vent and Vide have no quest goal kind** (battles already drive the boss; people, sources, notes and dreams would turn a goal into volume): an intention on them leaves the proposals unchanged, and the screen says so. `questFocusCovered` tells which.
- `intentionRing(item)` in `xp-equipment.ts` (the ring of the item's slot); the phone reads it with `readIntentionRing` (`xp-repo.ts`) from `readQuestView` (`xp-quest-repo.ts`, dynamic import, as xp-repo already imports it); `QuestView.focus` feeds one gray line on the quest card (fr/en/es).
- `QuestView.focus` also carries `oriented` (a goal of that ring is really proposed); with a covered ring but nothing to propose the screen says "rien à proposer de ce côté cette semaine".
- Tests: `xp-quest.test.ts` (4 more), `xp-equipment.test.ts` (`intentionRing`). No synced model or mark source changed.

## Open points (review, to decide with Mel)

- RESOLVED (Mel: yes): the week's intention now orients the weekly quest, see "Review follow-up". Feu, Vent and Vide have no quest goal kind, so an intention on them changes nothing; to decide later whether those rings deserve a goal kind (a Feu one would need the calendar of a battle's steps; a Vent one "meet someone" risks pushing for volume).
- The chapter says "un trophée de duel" instead of naming the battle (privacy: nothing of Mel's titles or reward text goes to Gemini). The epic asked for the battle to be named.
- "For good" holds on this phone only: `xp.equipmentMark` and `xp.sharpMark` are local; after a reinstall, sharpening levels restart (same as relics, 31.6).
- With the Atlas worn, the map on screen can differ from the "current region" quoted in the chapter.
- Item names and texts are French in the en/es locales.
