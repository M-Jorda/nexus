# Story 27.1: Shared rules — the energy estimate on the phone

Status: done

Epic 27 (local-first — rules on the phone).

## Decision
The shared rules live in `@nexus/types` (not a new `@nexus/rules` package): it already carries rules used at
run time by both sides (calendar.ts's expansion), is built into the API image and resolved by Metro from its
`dist` — **rebuild it (`pnpm --filter @nexus/types build`) before bundling the phone**.

## Acceptance criteria
1. `energy-model.ts` moves to `@nexus/types` (the API re-exports it from `lib/energy-model.ts`); the assembly of
   the estimate from loaded rows (`buildEnergyEstimate`) and its window (`energyWindow`) are shared too — the
   API's service only loads its rows. Proof of parity: the existing energy and coach tests pass unchanged (31).
2. The phone computes the estimate from its own tables: meals, weigh-ins, the watch's days (new
   `daily_activities`, v14, filled from Health Connect with or without the PC — the phone's reading wins, the
   server only fills missing days, nothing is pruned) and each session's heart rate (v14 columns on
   `workout_logs`, from Health Connect and from the training pull — the API's WorkoutLog exposes it now).
3. The profile read from the PC is kept on the phone (the estimate needs height, birth date, sex).
4. The week's nutrition summary is summed on the phone (as getSummary); the Accueil steps graph reads the local
   days. The "Données santé" diagnostic screen still compares with what the PC stored.

## Done
- API: `@nexus/types` energy-model.ts / energy-estimate.ts; energy-service.ts loads and calls them; WorkoutLog
  `avgHeartRate`/`maxHeartRate`; snapshot table `daily_activity` (400 days).
- Phone: WatermelonDB v14 (checked: 29 tables, no duplicate column, migrations equal to the schema), pull-only
  tables in the engine, `health-sync.ts::recordHealthLocally` (run at each sync, before the PC check),
  `offline/energy-repo.ts`, `offline/profile-store.ts`, `meals-repo.ts::summaryBetween`; estimate, steps week and
  summary hooks local; unused API calls removed.
- Checks: full API suite 603/603, live counts unchanged; tsc + local Android bundle OK; API redeployed.
- To check on the phone: the estimate matches the PC's (its loading mirrors energy-service.ts query by query, but
  WatermelonDB can't run outside the app).
