# Story 26.4: Job applications and the Voie

Status: done

Epic 26 (local-first). Engine from Story 26.1.

## Acceptance criteria
1. Job applications and their interviews (two tables: the AI adds interviews on the PC) are mirrored and edited
   on the phone; an interview moves an "applied" application to "interview" (phone and server); an
   application shows the notions met at it (cards carry `applicationId` since v11).
2. The battle (Feu) lives on the phone: one at a time, its steps are tasks (sent after it), its figures (steps
   done, days left, time gone, pace ±15 %) computed as battle-service.ts does; finishing keeps the first day.
3. Socles are written as habits (an existing habit of the same name becomes the socle; removed = archived); the
   evening examen (one per day) and a socle's learning are recorded locally and sent after their note
   (PARENT_NOT_FOUND until it arrives); a learning is filed by the API's `recordLearning`.
4. Examen and learning writes queued by the previous version still resume after the update.

## Not in this story (Epic 27)
The Terre / Vent / Vide cards (today's socles with their automatic rules, what was learnt from others, the
monthly retreat and the let-go list) still read their figures from the PC with the persisted cache; the monthly
retreat (Gemini, PC-made — OQ-1) and the let-go actions stay on the PC.

## Done
- API: `generic-sync.ts` handlers `job_application`, `job_interview`, `battle`, `examen_log`, `practice_learning`
  + snapshot tables (`practice_learning` always empty: a queue), `applicationId` on the card snapshot.
  Tests: 4 more in `sync-generic.test.ts` (16).
- Phone: WatermelonDB v11 (five tables + `cards.application_id`), five engine specs (battles before tasks;
  interviews, examens, learnings in the children pass), `offline/voies-repo.ts`; the battle, socle, examen,
  learning and application hooks local; battle / socle / application clients removed (examen and learning kept
  for the old queued writes).
- Checks: full API suite 594/594, live counts unchanged; tsc + local Android bundle OK; API redeployed.
