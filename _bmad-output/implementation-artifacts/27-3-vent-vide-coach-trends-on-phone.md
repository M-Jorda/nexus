# Story 27.3: The Vent, the Vide and the coach's trends on the phone

Status: done

Epic 27 (local-first — rules on the phone).

## Acceptance criteria
1. The Vent (notions by school, the week's count, the recent ones) and the Vide's let-go list (weak socles: fewer
   than 6 days done in 30; tasks open 30 days without a date or 14 days late, a step of the battle under way left
   out; what Mel keeps: 60 days) are shared rules in `@nexus/types` (voie-rules.ts); the API's services load and
   call them — proof: the Vent, Vide, coach and trend tests pass unchanged (27).
2. The phone computes both from its tables; the let-go actions (keep, archive, done, delete) are written on the
   phone (keeps: a synced `prune_keeps` table, one per item); the monthly retreat (Gemini, PC-made — OQ-1) is
   pulled into a read-only `retreats` table.
3. The coach's trend rules (coach-trends.ts, now shared) run on the phone when the PC can't be reached (after
   12:00, the PC's hour): the first new trend is notified with the template text; a trend kind isn't notified
   again within 7 days whichever side raised it; the battle's milestones and note links keep their own rhythm;
   at most one alert a day and the day of the Void stay.

## Done
- `@nexus/types`: `coach-trends.ts` (moved from the API, with `HealthData`), `voie-rules.ts`; vent-service.ts,
  void-service.ts and health-context-service.ts use them; generic-sync.ts: `prune_keep` handler, snapshot tables
  `prune_keep` and `retreat`. Tests: `sync-generic-voie.test.ts` (1 — apart: one file's requests reached the
  rate limit).
- Phone: WatermelonDB v15 (checked: 31 tables, no duplicate column, migrations equal to the schema); the
  engine's `localWins` flag (the watch's days) distinguished from a server-written read-only table (retreats);
  `voies-repo.ts::localVent / localVoid / pruneLocally`, `coach-repo.ts::localTrends`,
  `coach-background.ts` stands in for the PC; the Vent / Vide client calls removed.
- Checks: full API suite 604/604, live counts unchanged; tsc + local Android bundle OK; API redeployed.
