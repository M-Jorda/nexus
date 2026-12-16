# Story 25.1: API — retreat and let-go

Status: done

## Done
- Migration `20260926200000_vide` (additive): Retreat, PruneKeep. Applied live 2026-09-26 after backup `backups/manual/nexus-pre-vide-2026-09-26.dump`.
- `services/void-service.ts`, `routes/void/index.ts`, scheduler `void-retreat-monthly` (1st, 09:00 Paris).
- Found by the tests: an open battle step was suggested for letting go → excluded.
- Tests: `tests/integration/routes/void.test.ts` (3). Full suite 495/495; live counts unchanged.
