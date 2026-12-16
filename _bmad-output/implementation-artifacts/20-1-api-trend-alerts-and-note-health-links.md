# Story 20.1: API — trend alerts and notes ↔ health links

Status: done

## Acceptance Criteria
1. CoachAlert model; rule-based detectors (pure, `coach-trends.ts`): protein < 80 % of target over the last 4 logged days (≥ 3, today excluded); calories > target + 10 % on ≥ 4 of the last 5 logged days; no completed workout for ≥ 6 days (only if Mel trains); weight change > −0.2 kg over 3 weeks (≥ 3 weigh-ins); sleep < 6 h 30 average over ≥ 4 of the last 5 nights.
2. Daily at 12:00 Paris (BullMQ scheduler, tz Europe/Paris); 7-day cooldown per kind; Gemini phrases title + one concrete tip in the "coach sportif motivant" tone (COACH_INSTRUCTION); template text when Gemini fails — never lost.
3. Notes ↔ health: after a note is sorted, a keyword filter (douleur, mal, genou, dos, crevé, fatigue, faim, fringale, sommeil, dormi, blessure…) queues `coach-note-link`; Gemini relates it to the last weeks of workouts and meals; a note_link alert only when relevant; once per note. Other notes never reach the AI for this.

## Dev Agent Record
### File List
- apps/api/src/services/coach-trends.ts (+ test), coach-service.ts (+ test), src/workers/maintenance-worker.ts, sort-worker.ts
- apps/api/prisma/schema.prisma, migrations/20260925180000_coach/; packages/types (CoachAlert…)
- apps/api/tests/integration/routes/coach.test.ts
### Completion Notes
- Full suite 472/472, live counts unchanged. Backup nexus-pre-coach-20260925-1433.dump (32 tables) → migrate → api rebuilt. Next runs checked in Redis: trends Sat 26/09 12:00, review Sun 27/09 19:00 (Paris).
