# Story 23.1: API — battles, steps, pace, coach

Status: done

## Done
- Migration `20260926160000_feu` (additive): Battle, Task.battleId (SET NULL). Applied live 2026-09-26 after backup `backups/manual/nexus-pre-feu-2026-09-26.dump` (36 tables verified).
- `services/battle-service.ts`, `routes/battles/index.ts`; task-service battleId (owned check); sort `battle` flag + prompt; coach review battle line; maintenance `battle-check-daily` 12:05 Paris.
- Tests: `tests/integration/routes/battles.test.ts` (6); sort unit tests updated. Full suite 488/488; live counts unchanged.
- Mel's battle created live: "Finir le portfolio", 2026-10-31 (no steps yet).
