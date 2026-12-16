# Story 31.2: Every action, and the proofs

Status: review

Requirements: `../planning-artifacts/epics/epic-31-the-journey-xp-levels-adventure.md` — "Foundations" and "Story 31.2".
Builds on 31.1 (`31-1-xp-ledger-levels-traveller.md`). Streaks (31.3) are NOT part of this story.

## Tasks

- [x] New sources in `packages/types/src/xp-rules.ts`: meal, weigh_in, steps, record, note, dream, journal, person, source, retreat (values, rings, proof tiers per source, count limits). Rules version unchanged (1).
- [x] Pure helpers: `limitCounts`, `photoProof`, `stepsGoalReached`, `scanKind`, `isLegacyGain`, `xpRulesListing`.
- [x] Scanner (`apps/mobile/src/offline/xp-repo.ts`): one read per source, count limits, removal with the source, one full re-read for phones that already scanned.
- [x] Screen `app/xp-rules.tsx` "Comment gagner de l'XP", linked from `app/voyageur.tsx`; i18n fr/en/es.
- [x] Tests in `apps/api/src/lib/xp-rules.test.ts` (34 tests, 19 new).
- [x] README line "Le voyageur" extended.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`).

### Decisions

- Values (all in `xp-rules.ts`): meal 5 (3/day) · weigh-in 10 (1/day) · steps goal 15 · record 10 (3/session) · note 5 (3/day) ·
  dream 10 · journal 12 · person 15 · source 15 · retreat 150. Battle step 30 / won 200 unchanged, still declared.
- Proofs decided by the source: meal backed (x1.5 = 8) when `estimated` (the AI read a photo); weigh-in backed (15) when a
  photo is attached to it or taken the same day; steps measured (x2, so 15 base = 30 earned); session measured as in 31.1;
  everything else declared. `XP_PROOF_TIERS` lists what each source can reach; the gains list already shows the proof.
- Health first: no rule reads a weight, a calorie count or a fatigue value; only the proof changes an amount.
- Steps: read from `daily_activities` already on the phone (Health Connect is not read again), goal from the profile
  (`stepsGoal`, default 10 000). Removed if the day's steps drop under the goal.
- Records: the recap's own `recordIn` (records only, not "victories"), once per exercise per counted session, computed from
  `exerciseHistory`; `recordIn` is loaded with a dynamic import (training-repo <-> xp-repo cycle). Event key
  `<workoutId>:<exerciseId>`; it goes when the session stops counting or the exercise is no longer a record.
- Sources (Vent): the first non-deleted card naming a source (case-insensitive) dates that source; key = the name.
- Count limits are applied to the candidates (`limitCounts`), so an action over its limit has no event and one that falls
  out is removed like a deleted source; deleting an early meal pays a later one.
- Retreat: the PC writes it and the phone pulls it; it earns once, on the day it arrived (day of its `created_at`), key = month.
- Backfill: phones that already scanned under 31.1 only read the last 14 days, so the new sources would stay empty.
  `xp.fullScanVersion` (= `'2'`) makes the next scan read all history once more (`scanKind` = `rescan`); what it finds from before
  today is "Héritage". A fresh phone still does the normal backfill.
- No new synced entity (XpEvent reused): no sync checklist needed. `XP_RULES_VERSION` stays 1 (no existing amount changed).

### Review fixes

- Vent source key: `sourceKey(name)` in `xp-rules.ts` (trim, lowercase, over 100 characters cut with a short stable hash), so
  the key always fits the ledger's 100 characters; the phone uses it, the API stores what it sends. Tested with a >100-char name.
- Steps: the key is the date (one event per date, the row with most steps wins), `steps: { per: 'day', max: 1 }` added to the
  count limits. Events keyed by a row id are looked at (`seen`) and not candidates, so they are removed in the same pass as
  the date's event is created: no double pay.
- Records: every existing record event of a session the scan looked at (and did not skip) is in `seen`, so a removed exercise
  or unticked sets removes the event.
- Notes: a note with `sourceIds` (built by the AI from others) earns nothing. PC-written notes are not distinguishable on the
  phone, so they still count (3 a day).
- Records cost: a windowed scan works out a session's records only when it has no record event yet or was updated inside the
  window; a full read does them all. History is loaded once per exercise (`exerciseHistory` itself runs its 3 queries once).
- Rescan: `keepsGranted('rescan')` makes the scan use the `grantLate` path, so gains already seen never go down and old
  actions found share what is left under the cap (pure tests).
- i18n: the quiz threshold comes from `QUIZ_PASS_RATIO` (`quizNote(percent)`), the "one a day" repetition is gone from the
  weigh-in note, the French "y sont liés" is fixed. The intro sentence still names the x1 / x1,5 / x2 multipliers as text.
- Accepted, not changed: a steps habit (socle, 8 XP) and the steps goal (30 XP) can both pay for the same walking day.

### Sources not added (not in the phone's database)

- **Flashcards**: the phone has `cards` (notions) but no review session or review date, so "flashcard review session" has no source.
- **Spain chapters**: "seen" chapters are a list of ids in `localStorage` (`savoir.espana.seen`) with no date.
- **Dictated note (8)**: `audio_path` is emptied once transcribed, so a dictated note cannot be told from a typed one afterwards.
- **Barcode**: a meal added by barcode leaves no mark on `meal_entries`, so it counts as declared (backed only for the photo estimate).
- **Watch sessions on their own**: left to the existing session rule (linked watch session = measured session).

### Not verified

- Nothing run on a device: the scanner (volume and time of the rescan, `exerciseHistory` per exercise on a real history),
  the new screen and the i18n are checked by typecheck and lint only. The mobile has no automated tests: the scanner's
  pure parts are tested in `xp-rules.test.ts`, the reads themselves are not.
- Notes written by the PC or the AI also count (note 5, 3/day); retreats arrive from the PC without a gesture of Mel's.
- Steps count when the goal is reached, even for a day still in progress.
- `pnpm lint`: the same pre-existing error as 31.1 (`apps/api/src/services/energy-service.ts`, unused `DAY_MS`) and a warning in `note-sort.ts`.

### File List

- `packages/types/src/xp-rules.ts`
- `apps/api/src/lib/xp-rules.test.ts`
- `apps/mobile/src/offline/xp-repo.ts`
- `apps/mobile/app/xp-rules.tsx` (new), `apps/mobile/app/voyageur.tsx`
- `apps/mobile/src/i18n/{fr,en,es}/voyageur.ts`
- `README.md`
