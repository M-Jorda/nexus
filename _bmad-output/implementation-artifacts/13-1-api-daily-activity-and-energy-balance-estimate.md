# Story 13.1: API — daily activity and energy-balance estimate

Status: done

## Acceptance Criteria

See epics.md, Epic 13 / Story 13.1.

## Decisions (Mel asked not to be interrupted)

- Model (apps/api/src/lib/energy-model.ts, pure): weight trend = Hacker's Diet EMA (α 0.1) over weigh-ins; resting = Mifflin-St Jeor at the day's age and trend weight ("unknown" sex → average offset −78); expenditure = resting × 1.1 + watch active kcal when present, else resting × 1.2 + workouts' net cost (running 1 kcal/kg/km, cycling 0.3, other sets at MET 5 (strength) / 4, minus resting MET). Recalibration over the 28 days ending at the last weigh-in (≥ 2 weigh-ins 14+ days apart, meals logged ≥ 80% of days): observed = mean intake − Δtrend × 7700 / span; factor clamped 0.75–1.25. Projection after the last weigh-in: (intake − factor × formula) / 7700; a day without meals counts as balanced.
- Scale weigh-ins from Health Connect: `WeightLog.source = 'healthconnect'`, one per day, never over a manual one (weigh-ins are append-only, several a day possible → the model takes the day's last).
- Missing height / date of birth / weigh-in → no numbers, `missing` lists what to fill; unknown sex still estimates.
- One combined review at the end of Epic 13 (budget).

## Review Findings (Epic 13, one combined read-only layer, 2026-09-24) — 13 patch, 1 defer

- [x] [Patch] Calibration biased by a per-weigh-in EMA seeded in the window (−0.5 kg/week weekly → learned expenditure ~425 kcal/d too low) and intake/formula vs trend over different periods — least-squares slope of the window's weigh-ins (≥ 3 over ≥ 14 days), all means over the same days [energy-model.ts]
- [x] [Patch] Estimate anchored on a lagging trend (up to ~4.5 kg off with weekly weigh-ins) and the chart jumped — anchored on the fitted weight of the last weigh-in; displayed trend now a per-day EMA; projection drawn from that anchor [energy-model.ts, WeightChart.tsx, sante.tsx]
- [x] [Patch] Today's partial intake projected as a full day — `partial` day: never projected, "mangé … jusqu'ici" without balance [energy-model.ts, energy-service.ts, EnergyCard.tsx, EnergyWidget.vue]
- [x] [Patch] Edited/deleted scale weigh-ins undone by the next push — edit → source 'manual'; delete → 'dismissed' (hidden, never recreated) [weight-service.ts]
- [x] [Patch] One out-of-range value (off-wrist HR) rejected the whole push, retried on every sync — client drops values outside the server bounds [health-connect.ts]
- [x] [Patch] A failed Health Connect read overwrote stored values with null — unread = omitted, the server updates only the fields sent [health-connect.ts, energy-service.ts]
- [x] [Patch] Push awaited inside runSync (sync lock held, throttle never engaged on failure) — background `void`, throttle on attempts, one push at a time [sync-executor.ts, health-sync.ts]
- [x] [Patch] Partial-day watch totals below resting, or a watch not worn during a logged workout, understated the day — totals < resting ignored; activity = max(watch, workouts) [energy-model.ts]
- [x] [Patch] Concurrent pushes could duplicate scale weigh-ins / 500 — per-user advisory lock around the push [energy-service.ts]
- [x] [Patch] A session closed hours later added thousands of kcal — duration capped at 4 h [energy-model.ts]
- [x] [Patch] Weigh-ins older than the loaded history hid the estimate; the "missing weigh-in" prompt opened the profile — reach back to the last weigh-in (≤ 1 year); "Ajoute une pesée ci-dessous" [energy-service.ts, EnergyCard.tsx]
- [x] [Patch] Estimate not refreshed after a meal change — meal mutations invalidate it (mobile + web) [useNutrition.ts ×2]
- [x] [Patch] AC wording — "Dépense réelle estimée : X kcal/j", "Complète ton profil : il manque …"
- [ ] [Defer] The day's weigh-in is picked by server insert time (weigh-ins have no time of measure) — deferred-work.md

## File List

- apps/api/prisma/schema.prisma, migrations/20260924110000_daily_activity (DailyActivity, WeightLog.source)
- apps/api/src/lib/energy-model.ts (+ .test.ts, 8 tests)
- apps/api/src/schemas/activity-schema.ts, services/energy-service.ts, routes/activity/index.ts, routes/energy/index.ts, app.ts
- apps/api/tests/integration/routes/energy.test.ts (4 tests)
- packages/types/src/api.ts (DailyActivityInput, PutDailyActivityRequest, EnergyDay, EnergyEstimateResponse)

## Change Log

- 2026-09-24 — Implemented; API suite 366/367 (the 1 failure is the known live-worker BullMQ flake in chat.test.ts: the running API container consumes the job from the shared Redis). Migration not yet applied to the live DB (end of epic).
