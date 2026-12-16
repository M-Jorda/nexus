# Epic 31: The journey — XP, levels and an adventure

Mel, 2026-12-09. NEXUS gets a game layer: XP, levels, and an adventure that tells what he really did. Not a game
beside the app — the app's own actions feed it.

Direction chosen by Mel:

- **Universe**: fantasy. **Tone**: sober but playful. **Presentation**: text and numbers for now (sprites later, only if
  wanted).
- **Regularity first.** Proof (a photo, a watch session, steps…) earns more than a box ticked by hand; every action has
  its own XP.
- **No penalty.** A streak can break, but it can be taken back by doing certain things; a limited pause is allowed.
- Ideas kept: the five elements as five skills (1), a hero that evolves (2), an adventure with chapters and a map (3),
  quests and a weekly boss (4), a place that grows (5). Ranks and titles (6) come out of 31.1 for free.

Stories are delivered in order; each is usable on its own. **Everything below marked "starting value" is tuned by
playing, not decided here.**

## Foundations (do not reopen without Mel)

- **Local-first**: XP is computed on the phone, offline, and synced like any entity (`XpEvent`, tombstones, last-write-wins).
- **One scanner, not hooks.** `syncXp()` reads the day's data (sessions, habits, meals, weigh-ins, lessons, notes…)
  and writes the missing `XpEvent`s. Its key is `(source, sourceId)`, so running it twice, or over all the history,
  gives the same result. No call scattered through the write paths; it runs after a sync, when the app comes back to
  the foreground and right after a session is finished (to show "+40 XP").
- **Rules are pure** and live in `@nexus/types` (`xp-rules.ts`), versioned (`rulesVersion` on each event), so tuning
  them never rewrites what was already earned.
- **The five rings are the five skills**, with their own meaning kept (Epics 21–25):
  Terre (the body and the day's goals: training, nutrition, weigh-ins, steps, habits, daily objectives),
  Eau (what is learned: lessons, quizzes, cards, Spain), Feu (the battle with a deadline: its steps and its victory),
  Vent (other schools: people and sources met, the Sunday question), Vide (stepping back: evening review, journal,
  dreams, notes, the monthly retreat). *Decided: the body in Terre (the foundation), no sixth skill.*
- **Proof tiers** multiply the base XP: declared ×1 (ticked by hand), backed ×1.5 (a photo, a barcode, a typed note
  attached), measured ×2 (a watch session, steps, heart rate, anything that comes from the sensors or a sync).
- **Health first**: no XP for eating less, for weight lost, or for training through fatigue; a rest day is a normal
  day for the streak (31.3). A daily cap per ring (starting value 120 XP) stops grinding.
- Single user: no ranking against others — the rival is the past self. Nothing in the data model prevents more users later.

## Story 31.1: The XP ledger, levels and the traveller

As Mel, I want what I do to earn XP and levels, so that I see my regularity grow.

- `XpEvent` (id, userId, day, ring, source, sourceId, amount, proof, rulesVersion) in Prisma, the offline schema and sync
  (run `sync-guard`). Removed with its source.
- `@nexus/types/xp-rules.ts`: base XP per action and ring, proof multipliers, daily cap per ring, level curve. Starting
  values: a finished session 40 · habit ticked 8 · lesson read 25 · quiz passed 40 · evening review 20 · battle step 30 ·
  battle won 200 · monthly retreat 150 · meal logged 5 (3 a day) · weigh-in 10. A level costs `100 + 40 × level` XP.
- `syncXp()` as above, first over **these sources**: sessions, habits, lessons, evening review. First run backfills the
  history, marked "Héritage" so the starting level is explained.
- **The traveller** screen (opened from Accueil and the Voies tab): global level and XP to the next, one bar and level
  per ring, the dominant ring giving a **title** ("Moine du Vent", "Gardien de la Terre"…), the last gains as a list
  ("+40 · Séance · Terre · mesurée par la montre"). Titles and ranks per ring are plain text for now.
- Level up: a quiet sentence and a number, no modal.
- Gains shown where they happen: "+40 XP" on the finished session's recap (30.5), a line after a lesson or a tick.

## Story 31.2: Every action, and the proofs

As Mel, I want each action to count, and what is proven to count more.

- The other sources: nutrition (meal, photo meal, barcode), weigh-ins and their photo, steps and watch sessions (Health
  Connect), flashcards, Spain chapters, notes and dictation, dreams, journal, people and sources (Vent), battle steps
  (Feu), monthly retreat (Vide), the training records (a bonus per record, not for each set).
- The proof tier of each event is decided by its source and shown in the gains list.
- Rules shown in a "Comment gagner de l'XP" screen, generated from `xp-rules.ts` (never written twice).
- Tests: every rule, the caps, the proof tiers, idempotence and the backfill.

## Story 31.3: Streaks, pause and taking it back

As Mel, I want a streak that can break without punishing me, and that I can take back.

- **Day streak**: a day counts with at least 10 XP. Bonus: +1 % XP per day of streak, up to +50 % (starting values).
- **Breaking**: a missed day breaks it. The old length stays shown ("série brisée : 12 jours") for 3 days.
- **Taking it back** — "Renaissance": within 48 h of the break, 3 actions from 2 different rings restore the
  previous length (the missed day is not counted). Once every 14 days at most.
- **Pause** — "Repos": Mel starts it (illness, travel), up to **7 days a month** in total. The streak is frozen, no
  bonus grows, nothing is lost. Past the quota, the normal rule applies. The quota is shown before starting.
- Per-ring weekly regularity (weeks with 4 active days or more) shown next to the day streak.
- Rest days planned in the training programme never break anything.

## Story 31.4: Quests and the weekly boss

As Mel, I want a weekly aim that is bigger than one action.

- **The weekly quest**: three goals picked from his real week (the coach's weekly review proposes them: sessions
  planned, a lesson streak, a habit) — accepted or ignored, never imposed.
- **The boss**: an active Feu battle is the boss. Its health falls with the steps done and the quest's actions; its
  deadline is the duel's end. Winning pays the battle's XP and shows Mel's own "reward" text (the Battle already has
  `why` and `reward`). No Feu battle: a boss named from the week's hardest goal, or none.
- Each week ends with a short result ("Quête réussie · +120 XP bonus") — a failed quest costs nothing.

## Story 31.5: The adventure — chapters and the map

As Mel, I want the app to tell my journey, so that regularity feels like going somewhere.

- **A map in text**: regions unlocked by the global level, each with a name, a short description and what it asks
  (a level, a streak, a battle won). Reaching one is an event in the gains list.
- **The weekly chapter**: written by Gemini from the real week (sessions, lessons, battle steps, the streak, the
  region), in the fantasy tone, short, on Sunday with the coach's review. On the phone, offline, with a template
  fallback when Gemini cannot be reached; never invents a fact that is not in the week's data.
- The journal of chapters is a list on the traveller screen; each can be read again.
- Nothing is added to the PC: the AI call goes through the same queue as the coach's text (Epic 28).

## Story 31.6: The place that grows and relics

As Mel, I want a place of mine that grows with the regular work.

- A text "refuge": one building per ring (forge — Terre, library — Eau, hearth — Feu, watchtower — Vent, quiet hall —
  Vide), each with levels that follow the ring's level, a description and what it changed ("La forge : niveau 3").
- **Relics**: milestones turn into named objects with a line each ("Premier mois sans manquer un dimanche"), listed in
  the refuge. Never lost.
- Sprites, if wanted, come later and replace text only.

## Story 31.7: Equipment

As Mel, I want objects earned by real milestones that I can equip, so that my journey has things I keep.

- **Five slots, one per ring**: weapon (Feu), shield (Terre), grimoire (Eau), cloak (Vent), amulet (Vide). One item per
  slot; swapping is free, at any time.
- **Four rarities**: common, rare, epic, legendary — decided by the milestone, not by luck. **No random drops, no
  chests**: Mel always knows what earns an item. Starting catalogue (to tune): *Lame du premier combat* (first Feu
  battle won), *Bouclier du septième jour* (4 weeks of 5 active days), *Grimoire des 25 leçons* (25 lessons read),
  *Cape du voyageur* (10 people or sources met), *Cendre de la première retraite* (first monthly retreat). A won battle
  also gives an object named after it, with Mel's own `reward` text on it. A legendary one a year at most (100-day
  streak, a year of retreats).
- **An object is Mel's for good**: never lost, never worn out. Equipped items **sharpen** (a visible level) as he acts
  regularly in their ring — a sign of attachment, not a statistic.
- **What an item changes — no XP bonus (Mel, 2026-12-09)**:
  1. the **story**: the weekly chapter (31.5) names the equipped items and the battle behind them (Gemini, only from
     facts in the data);
  2. **comfort**, bounded and useful, wired only once the feature exists (31.3 for the first two): *Sablier* +1 day of
     Repos a month, *Plume de phénix* Renaissance every 10 days instead of 14, *Carte* opens a map region one level
     earlier (31.5);
  3. a **title** or cosmetic line for the items with no effect.
- **Intention of the week**: on Monday Mel may pick the item to put forward; it orients the week's quest (31.4) and is
  quoted in the chapter. Optional, never imposed.
- **Health first**: no item is earned by volume, weight lost or training through fatigue. Taking the full monthly Repos
  quota well can give a purely cosmetic object, so a pause is never felt as a failure.
- **Data**: owned items are **derived** from the existing data and the ledger by pure rules (`@nexus/types/equipment.ts`,
  tested) — no new table for what is owned. What is equipped (and the week's intention) is a small synced preference;
  find how the phone already keeps synced settings and mirror it. Run `sync-guard` if a table is added.
- **UI**: an "Équipement" section on the traveller screen (31.1) — the five slots with the item, its rarity and level,
  a list of owned and of **locked items with what earns them**, a sentence when one is gained. Text and numbers.

## Story 31.9: Yesterday's self

As Mel, I want my only adversary to be myself of yesterday, so that I measure progress on my own pace, across the whole
app, without ever being punished.

- **The comparison**: today's XP against yesterday's, over every ring and action (meals, sport, lessons, notes...),
  computed from the ledger on the phone. The effort compared leaves out every bonus (quest, this bonus, the streak's
  percentage, the Héritage), so there is no feedback loop.
- **Better than yesterday**: a small fixed bonus (+10 XP), once a day, written as a ledger event (`yesterday`, sourceId =
  the day, ring Vide), outside the daily cap, not a day's activity for the streak. Yesterday must have counted at least
  10 XP (a streak day).
- **Worse than yesterday: neutral.** NO XP is ever removed (Foundations: the ledger never decreases, a pause is never a
  failure). It is shown gently ("encore N XP pour dépasser hier"), never negatively.
- **No comparison** on a Repos day (yesterday or today) or when yesterday has nothing to beat: nothing shown.
- **UI**: one understated line on the traveller screen, "Hier : N XP · Aujourd'hui : M XP", and the bonus with its proof
  in the gains list; "Comment gagner de l'XP" lists the rule, generated from the constants.

## Story 31.8: The forge (deferred)

Not planned yet. Each ring would give a material for a regular week (Fer — Terre, Encre — Eau, Braise — Feu,
Plume — Vent, Cendre — Vide), capped per week, to craft items at the refuge's forge (31.6). It adds a second currency
and a synced ledger of materials: decide after 31.7 has been lived with.

## Decisions (Mel, 2026-12-09)

1. The body stays in Terre — no sixth skill.
2. The starting values above are the ones to play with first; they live in one file (`xp-rules.ts`).
3. The traveller shows on Accueil (a small tile) and in the Voies tab (the full screen).
4. Equipment (2026-12-09, Mel trusted the recommendation): no XP bonus from items, only story and comfort; milestone
   items only in the first version (the forge is 31.8, deferred); an item won is kept for good.
