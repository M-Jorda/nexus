# Story 27.2: The calendar and the Terre computed on the phone

Status: done

Epic 27 (local-first — rules on the phone). Re-scoped 2026-09-30: the calendar and the Terre are the screens used
every day (the gym, offline); the Vent, the Vide and the coach's trends move to Story 27.3.

## Acceptance criteria
1. The Terre (today's socles, their automatic checks — steps against the goal, a set done — their streaks, the
   ones struggling, the full days paused by absences, the day's principle, the examen) and the calendar's
   automatic checks are shared rules in `@nexus/types` (practice.ts, calendar-auto.ts; the habit streak moves
   there too). The API's services load their rows and call them — proof: the existing practice, calendar, coach
   and habit tests pass unchanged (35).
2. The phone computes both from its tables: a socle whose rule is met is checked by a local check-in (sent by the
   sync, never unchecked); the calendar of a range — events, domains, checks by hand and by rule, birthdays, the
   Feu deadline — no longer calls the PC.
3. The reminders read the local Terre (the examen) and the local rules.

## Done
- `@nexus/types`: `habit-streak.ts` (moved from the phone), `practice.ts` (principles, `autoCheckedSocles`,
  `buildPractice`), `calendar-auto.ts` (`autoRuleDays`, `autoRange`, `rangeCompletions`); practice-service.ts and
  calendar-service.ts load and call them.
- Phone: `voies-repo.ts::localPractice`, `calendar-repo.ts::localCalendarRange`; `usePractice`,
  `useCalendarRange` and ReminderSync local; `events.api.ts` and `practice.today` removed.
- Checks: full API suite 603/603, live counts unchanged; tsc + local Android bundle OK; API redeployed.
