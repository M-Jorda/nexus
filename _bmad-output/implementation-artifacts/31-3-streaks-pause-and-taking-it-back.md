# Story 31.3: Streaks, pause and taking it back

Status: review

Requirements: `../planning-artifacts/epics/epic-31-the-journey-xp-levels-adventure.md` — "Foundations" and "Story 31.3".
Builds on 31.1 and 31.2 (`31-1-*.md`, `31-2-*.md`). Quests (31.4) are NOT part of this story.

## Tasks

- [x] Pure rules in `packages/types/src/xp-streak.ts` (all starting values are constants there): day threshold, bonus, break, 3-day display, Renaissance, Repos quota, programme rest days, weekly regularity, rules listing.
- [x] `xp-rules.ts`: `XP_RULES_VERSION = 2`, `xpFor(source, proof, bonusPct)`, `eventRaw` (version-1 events untouched), `bonusForNew` (no bonus for the Héritage).
- [x] Stored bonus: `XpEvent.bonusPct` (types, Prisma + hand-written migration NOT applied, API sync schema/snapshot, offline v36 column + migration, model, local-sync).
- [x] Scanner: touched days worked out oldest first, bonus from earlier days frozen into new events, before the day's cap; Repos/Renaissance never rewrite granted amounts.
- [x] Marks (Repos days, Renaissances) kept in the ledger; `startRest`, `endRest`, `takeRebirth` in `xp-repo.ts`; `readTraveller` returns streak, rest, rebirth, regularity.
- [x] UI: traveller screen (streak, bonus, "série brisée", Renaissance with progress, Repos with quota before starting and early end, weekly regularity per ring, "série +10 %" in the gains), Accueil tile line, rules screen section from the constants; i18n fr/en/es.
- [x] Tests: `apps/api/src/lib/xp-streak.test.ts` (34), integration test for `bonusPct` and a Repos mark.
- [x] README "Le voyageur" line extended.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`).

### Decisions

- **Storage route**: no synced preferences entity exists (the profile is the PC's online-first record, `database.localStorage`
  is not synced). Instead of a new `StreakMark` entity, the marks reuse the ledger: an `XpEvent` of amount 0 with source
  `rest` (one per day of Repos, `sourceId` = the day) or `rebirth` (`day` = the day taken, `sourceId` = the missed day it
  takes back), ring `terre`, proof `declared`. They sync, tombstone and delete with the account for free. They are not
  gains: `readTraveller` leaves them out of totals and lists; the scanner never removes or reworks them (`eventRaw` freezes
  unknown sources). Cost accepted: the ledger holds two non-gain sources.
- **Bonus storage**: one new column `bonusPct` on `XpEvent` (Prisma `Int @default(0)`, migration
  `20261209130000_xp_event_bonus`, offline schema v36 `addColumns`), API zod `0..100`, default 0 for an older phone.
- **Streak is derived** (`streakState`): walks days from the first ledger day. Day counts at >= 10 XP. A missed day breaks a
  running streak unless neutral: effective Repos day, planned rest day of the programme, or a day bridged by a Renaissance
  (from the missed day to the day before the Renaissance). Today is never "missed". a Repos day that earned nothing is frozen; one that earned >= 10 XP counts like any day (see Review fixes).
- **Bonus**: `min(50, length through yesterday)` %, from earlier days only; frozen into new events by the scanner (touched
  days oldest first, day totals kept up to date as groups settle); `round(base x proof x (100+bonus)/100)` before the cap
  (`capDay` unchanged, cap stays 120). Héritage events get 0. A bonus is never recomputed: existing version-2 events keep
  their stored `bonusPct` when the cap is shared out again.
- **Version**: `XP_RULES_VERSION = 2` for new events. A version-1 event is "fixed" (amount untouched, spends the cap first);
  only a better proof (the watch linked later) works it out again, under version 2 with no bonus. `keepsGranted`/`grantLate`
  behaviour is unchanged. Tested in `xp-streak.test.ts` (`eventRaw`).
- **Break and display**: `broken` is the last break, shown while `daysSince <= 3` (day after = 1), even if a new streak of 1
  has started.
- **Renaissance**: window = the two days after the missed day (48 h). Actions = ledger events with amount > 0 on days after
  the missed day up to today (any ring, legacy irrelevant). Visible when the window is open and the 14-day cooldown is over
  (`available`); the button appears when 3 actions and 2 rings are reached (`ready`). Cooldown: rebirth day + 14 <= today.
- **Repos**: starts today only (a past day is never rewritten), N chosen among 1..days left this month (chips, no text
  field). A period over a month boundary takes each month's own quota and stops at the first month with none. Ending early
  tombstones the rest days from today on; days already behind stay protected and count in the quota. Past quota (more than 7
  marked days in a month) the extra days are ignored by `effectiveRestDays`, so the normal rule applies.
- **Programme rest days**: the phone has no stored "programme"; the programme is the calendar's `workout` events (weekly
  rules, `listOccurrencesBetween`). A planned rest day = a day with no planned session in a Monday-Sunday week that has at
  least one. Computed from today's calendar rules for all past days (a rule edited later changes the past for display and
  for the bonus of NEW events only; granted amounts never move).
- **Weekly regularity per ring**: an active day = >= 10 XP in that ring; a week is regular from 4 active days; `weeks` = run
  of regular weeks ending this week if already regular, else last week.
- The streak counts Héritage days too (real history), only the bonus excludes them.

### Review fixes

- A Repos day with >= 10 XP counts (length +1): starting Repos late in the day no longer loses what today earned (`streakState`, tested). Idle Repos days stay frozen.
- Double tap: `startRest`, `endRest`, `takeRebirth` run one at a time through `exclusive()` (waits for a scan in progress, then the previous write); the buttons are disabled while one runs. `rest.days` is deduplicated and sorted by the pure `upcomingRestDays` (tested).
- The calendar error is no longer swallowed: in the scanner it fails the pass (the day stays unscanned, so no too-low bonus is frozen); in `readTraveller` it is `console.warn`ed and no broken streak or Renaissance is shown for that read.
- Legacy gains skip `bonusOn` (no streak computation for the Héritage).
- Accepted: version-1 events are no longer re-paid after a cap shift (they are fixed amounts; a freed cap does not raise them).
- UI: French (and en/es) plurals for "série brisée : 1 jour"; `rebirth.progress` gets `needRings`; "Renaissance possible à partir du <date>" during the 14-day cooldown; an alert when `startRest` returns no day (quota used up).

### Not verified

- Nothing ran on a device: the scanner changes (chronological order, `plannedRestFor` cost over long history, the v36
  migration 35 -> 36), the screens and `startRest`/`endRest`/`takeRebirth` are checked by typecheck and lint only. The mobile
  has no automated tests; the rules are tested as pure functions, the scanner glue is not.
- The migration SQL was written by hand and not applied to the real database; the integration tests ran on the `_test`
  database (which applies it).
- A scan that finds an old action late (past the 14-day margin) computes its bonus from the current calendar rules.
- A Renaissance recorded on one phone while another phone has not pulled the marks yet may compute a different streak until
  they sync.
- `pnpm lint`: the pre-existing `energy-service.ts` `DAY_MS` error and `note-sort.ts` warning only.
- `sync-guard` not run (the checklist was applied by hand: Prisma + migration, types, API schema/snapshot, offline v36, model, local-sync; delete-account cascades unchanged).

### File List

- `packages/types/src/`: `xp-streak.ts` (new), `xp-rules.ts`, `entities.ts`, `index.ts`
- `apps/api/`: `prisma/schema.prisma`, `prisma/migrations/20261209130000_xp_event_bonus/` (new), `src/services/generic-sync.ts`, `src/lib/xp-streak.test.ts` (new), `src/lib/xp-rules.test.ts`, `tests/integration/routes/sync-generic-voie.test.ts`
- `apps/mobile/`: `app/voyageur.tsx`, `app/xp-rules.tsx`, `src/offline/{xp-repo,schema,migrations,local-tables,local-sync}.ts`, `src/offline/models/XpEventModel.ts`, `src/components/accueil/VoyageurTile.tsx`, `src/i18n/{fr,en,es}/voyageur.ts`
- `README.md`
