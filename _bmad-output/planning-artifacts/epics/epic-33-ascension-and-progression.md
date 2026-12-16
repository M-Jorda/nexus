# Epic 33: Ascension and a long progression

Mel, 2026-12-10. The journey of epic 31 gets a long road and a prestige system: levels that take days, then weeks, then
months; a reset that Mel triggers when he wants, paying more the longer he waits; points, items and passive effects to
spend; a map redistributed on the new scale. Mockups: the "NEXUS — maquette de la refonte visuelle" artifact (boards 4
and 5).

Direction chosen by Mel:

- **Slow levels.** Passing level 2 takes a few days, level 3 two weeks, level 4 a month, and so on (see 33.1).
- **Ascension at will.** Available from level 3. Mel decides when. The longer he waits (level 4, 5…), the more he gets.
- **Back to level 1** after an Ascension, with an **honorary title** that stays for good.
- **Several Ascensions.** Each one gives points, items or passive effects.
- **No seasons for now.** The map's regions are redistributed (33.5).
- Everything marked "starting value" is tuned by playing, not decided here.

## Foundations (do not reopen without Mel)

- **Nothing real is lost.** An Ascension resets the *level of the game* (global level, ring levels, the map's progress),
  never what Mel actually did: items, relics, the refuge, the history, streak records and the ledger stay.
- **Local-first, rules in `@nexus/types`.** The Ascension is a ledger mark (`ascend`, like `equip`/`intent`), so no new
  table: it syncs as an `xp_event`. Rules live in a new `xp-ascension.ts`, versioned.
- **The daily cap per ring (120 XP) never moves.** Multipliers help only below the cap, so no bonus can be farmed.
- **Health first**, as in 31: nothing rewards eating less, losing weight or training through fatigue.
- **Revisits decision 4 of epic 31** ("no XP bonus from items"): the characteristics and the passive tree of this epic
  do give small, capped XP bonuses. Equipment keeps its comfort-only effects.

## Story 33.1: The new XP curve

As Mel, I want levels that take real time, so that a level means something.

- XP to pass level `L` → `L+1`: `300 × L² + 100 × L` (starting value). At about 100 XP a day that is: 1→2 400 XP (4
  days), 2→3 1 400 (2 weeks), 3→4 3 000 (1 month), 4→5 5 200 (7 weeks), 5→6 8 000 (11 weeks), 6→7 11 400 (16 weeks).
  Cumulative: level 3 ≈ 18 days, 4 ≈ 7 weeks, 5 ≈ 3 months, 6 ≈ 6 months, 7 ≈ 10 months, 8 ≈ 15 months.
- `XP_RULES_VERSION` goes to 3. The level curve is the only rule that changes: base XP per action, proofs, the cap and
  the bonuses stay.
- **Migration of what Mel already has**: his existing XP is not thrown away and he does not drop levels. The whole
  lifetime total at the day of the update is converted once into Éclats (33.2) at the Ascension rate, and the game
  starts at level 1 on the new curve ("Héritage", shown as such). *Confirmed by Mel, 2026-12-11.*
- The level-up sentence, the titles and the traveller screen read the new curve; the "Comment gagner de l'XP" screen
  shows it, generated from `xp-rules.ts`.

## Story 33.2: The Ascension

As Mel, I want to start over when I choose, with more the longer I waited, so that waiting is a real decision.

- **Available from level 3.** A screen shows what he would get now and what he would get at the next level ("si tu
  attends le niveau 4 : 11 Éclats").
- **Éclats earned** = `floor(cycle XP ÷ 500 × (1 + 0.15 × max(0, level − 3)))` (starting values; the cycle XP leaves
  out bonuses, like 31.9's effort). Level 3 → 3, level 4 → 11, level 5 → 26, level 6 → 52, level 7 → 94.
- **Reset**: global level, ring levels, the map's progress and the current quest. **Kept**: items, relics, refuge,
  history, streak records, Éclats, characteristics and passives already bought, past Ascensions.
- **Honorary title** per Ascension, permanent, shown before the ring title ("Initié · Marcheur du Feu"): Initié, Adepte,
  Vétéran, Gardien, Maître, Sage, Archonte, Légende (then numbered). Each Ascension is also an event in the gains list.
- Never forced and never lost: an Ascension can be postponed forever; it is confirmed in two steps (what resets, what
  stays); the mark can be revived but not edited.
- An Ascension unlocks what cannot be had otherwise: higher item tiers, passive-tree nodes and the map's mode II (33.5).

## Story 33.3: Éclats, points, items and passives

As Mel, I want something to spend my Éclats on, so that each Ascension makes the next road different.

- **Spending** (per Ascension, at will, kept for good): characteristic points, Ascension items from a small shop sorted
  by tier, nodes of a passive tree (about 30 nodes, each costing Éclats, some needing a number of Ascensions).
- **Passive effects, small and capped**: a few % XP on one ring, one more quest slot, a bigger Repos quota, a Renaissance
  that waits less, a slightly higher weekly quest ceiling. None touches the daily cap or health rules.
- **Ascension items**: a new tier above legendary, with their own slots; worn like the equipment of 31.7.

## Story 33.4: Characteristics and the hero sheet

As Mel, I want five characteristics and a sheet that shows who I became.

- One characteristic per ring: Vigueur (Terre), Esprit (Eau), Volonté (Feu), Rayonnement (Vent), Sérénité (Vide).
  They grow with the ring's level and with the points Mel places; they carry across Ascensions.
- Each gives one small effect (starting values): Vigueur +XP on sport and habits, Esprit +XP on lessons and quizzes,
  Volonté +damage to the boss and +XP on battle steps, Rayonnement +XP on people and sources, Sérénité +1 Repos day a
  month and a shorter Renaissance. Capped, shown with their source.
- **The hero sheet** (board 4): title and level, the five characteristics, the road of ranks, the active bonuses.

## Story 33.5: The map, redistributed

As Mel, I want the regions spread over the new scale, so that each one is a real milestone.

| Region | Asks (new) | Reached after about |
|---|---|---|
| Le Seuil | level 1 | day 1 |
| La Plaine | level 2 | 4 days |
| La Lisière | level 3, streak 7 | 18 days |
| Les Collines | level 4 | 7 weeks |
| Le Gué | level 5, 1 battle won | 3 months |
| Les Plateaux | level 6, streak 21 | 6 months |
| La Citadelle | level 7, 2 battles won | 10 months |
| Le Sommet | level 8, streak 30 | 15 months |

- **Mode II, III…** after each Ascension: the same regions with harder asks (streak × `1 + 0.5 × N`, `N` more battles
  won), a different palette, and a "mode" tag on the chapter. Levels do not scale (they restart at 1).
- The weekly chapter (31.5) and the regions screen read the mode; reached regions of past modes stay in the journal.

## Decisions (Mel, 2026-12-10)

1. Ascension at will from level 3; the reward grows with the level reached.
2. Honorary title after each Ascension; back to level 1.
3. Several Ascensions, each giving points, items or passive effects.
4. The XP accounting system above is accepted. The migration of existing XP (33.1) is confirmed: converted once into Éclats (2026-12-11).
5. No seasons for now. The regions of the map are redistributed.
