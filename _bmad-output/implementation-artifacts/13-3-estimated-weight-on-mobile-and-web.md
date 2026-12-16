# Story 13.3: Estimated weight on mobile and web

Status: done

## Acceptance Criteria

See epics.md, Epic 13 / Story 13.3.

## Decisions

- Mobile (Santé → Poids): EnergyCard above the chart (today's estimated weight, the day's expenditure and source, intake/balance, real expenditure when recalibrated or the formula + why not yet, average-formula note when sex is missing, water-weight caveat); WeightChart draws the projected days after the last weigh-in dashed. Computed on the PC: hidden offline.
- Weight mutations now invalidate ['weight'] so a weigh-in refreshes the estimate.
- Web: no weight page exists (and no profile editing — personal info is mobile-only) → an "Poids estimé" dashboard widget; its missing-profile prompt points to the mobile Profil screen.
- `to` = the device's calendar day.

## File List

- apps/mobile: src/api/energy.api.ts, src/components/health/EnergyCard.tsx, src/components/health/WeightChart.tsx (projection), src/hooks/useWeight.ts, app/(tabs)/sante.tsx
- apps/web: src/api/energy.api.ts, src/composables/useEnergy.ts, src/components/dashboard/EnergyWidget.vue, src/views/DashboardView.vue (+ test mock)

## Change Log

- 2026-09-24 — Implemented. Mobile typecheck/bundle OK; web vue-tsc, 83/83 tests, build OK.
- 2026-09-24 — Review fixes applied (see 13-1 Review Findings). Status → done.
