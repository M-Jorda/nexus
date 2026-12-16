# Story 31.9: Yesterday's self

Status: review

Requirements: `../planning-artifacts/epics/epic-31-the-journey-xp-levels-adventure.md` — "Story 31.9".
Builds on 31.1 (ledger), 31.3 (Repos), 31.4 (a bonus event outside the cap).

## Tasks

- [x] Pure rules in `packages/types/src/xp-yesterday.ts`: `effortOf` / `dayEffort` (no bonus counted), `compareYesterday` (none / behind / ahead), `yesterdayEventAmount` (idempotent), `isBonusSource` (quest + yesterday), `yesterdayRulesListing`.
- [x] Every reader that skipped the quest bonus now skips any bonus source (`isBonusSource`): scanner day groups, streak input, regularity, Renaissance, relics and equipment (`xp-repo.ts`, `xp-equipment.ts`).
- [x] Phone: `grantYesterdayBonus` writes the event after each scan (`xp-repo.ts`); `readTraveller` returns `yesterday`.
- [x] UI: one line on `voyageur.tsx`, the rule on `xp-rules.tsx` (from the constants), source label "Mieux qu'hier" in the gains list; i18n fr/en/es.
- [x] Tests: `apps/api/src/lib/xp-yesterday.test.ts` (7).
- [x] README "Le voyageur" line extended.

## Dev Agent Record

### Decisions

- **Numbers (starting values)**: bonus +10 XP (a weigh-in; a workout is 40, a lesson 25), once a day; yesterday must be worth at least 10 XP (`STREAK_DAY_MIN_XP`). The daily total can grow by 10 at most from this.
- **No loss, ever**: "behind" and "equal" are one neutral state; the screen only says what is left to pass yesterday. Deviation from the verbatim idea ("you lose a little XP"): none beyond the agreed design, the loss side is dropped on purpose.
- **No feedback loop**: the compared effort excludes `quest`, `yesterday`, the streak percentage (amount / (1 + bonusPct)) and the Héritage rows.
- **Ring**: Vide (knowing yourself); the event is exempt from the daily cap, like the quest bonus.
- **Strictly better**: today must exceed yesterday (equal pays nothing).
- **When**: written during the scan that follows an action, the day it is earned (`sourceId` = the day, `day` = today); never rewritten, lowered or removed, even if the action behind it is deleted later; a tombstoned one is revived.
- **Repos**: only Repos marks cancel the comparison (not the programme's planned rest days, which still cost no XP loss since nothing is ever removed).
- **Synced**: no Prisma model, mobile table or synced type changed; one new `source` value (`yesterday`) in the existing synced `xp_event` (the API checks `source` as a string, like `quest`).

### Review fixes

- **Capped rings**: `dayEffort` groups by ring (`EffortRow.ring`) and counts `min(cap, sum of efforts)`; a ring whose stored total reached `XP_DAILY_CAP_PER_RING` counts as the cap, so a full day at +31 % still equals a full day at +30 % (no drift). Test added.
- **Wording**: the screen line is now "Effort d'hier : N · d'aujourd'hui : M (hors bonus)" (fr/en/es) because the compared effort is not the XP earned shown elsewhere; the rules text says the same.

## Open points

- Whether the bonus should rather go to the ring that earned most today.
- The planned rest days of the training programme do not cancel the comparison; only Repos does.
