# Story 13.2: Mobile — Health Connect

Status: done

## Acceptance Criteria

See epics.md, Epic 13 / Story 13.2.

## Decisions

- `react-native-health-connect` 4.1.3 (its v4 ships the Expo plugin; the deprecated `expo-health-connect` must NOT be added — duplicate Kotlin class). The plugin adds the rationale activity / alias but NOT the `android.permission.health.READ_*` permissions: declared in app.json. `expo-build-properties`: minSdk 26 (Health Connect), compile/target 36 (RN 0.85 defaults, as the README asks).
- Read types: Steps, ActiveCaloriesBurned, TotalCaloriesBurned, HeartRate, RestingHeartRate, SleepSession, Weight. Mi Fitness / Zepp often publish total calories and raw heart-rate samples only: total kcal is pushed too (server derives active = total − resting, migration 20260924120000), resting HR falls back to the day's minimum.
- Per local day, last 14 days; a night belongs to the wake-up day (18:00 → 18:00). An aggregate with no data origin = unknown (null), not 0.
- The native module is required lazily: the current dev build (without it) shows "Indisponible dans cette version" instead of crashing. Push after each sync, throttled to 30 min, never throws; "Synchroniser maintenant" forces it.
- Needs an EAS build before Mel can test (native module + manifest).

## File List

- apps/mobile/app.json (permissions, build properties, plugin), package.json, pnpm-lock.yaml
- apps/mobile/src/lib/health-connect.ts, src/offline/health-sync.ts, src/offline/sync-executor.ts
- apps/mobile/src/components/settings/HealthConnectSection.tsx, app/settings/index.tsx
- apps/api: DailyActivity.totalKcal (migration 20260924120000_daily_activity_total_kcal), energy-model (total → active) + test, activity-schema, energy-service; packages/types DailyActivityInput.totalKcal

## Change Log

- 2026-09-24 — Implemented. Typecheck/lint clean, Android bundle OK (library included), API energy tests 13/13.
- 2026-09-24 — Review fixes applied (see 13-1 Review Findings). Status → done.
