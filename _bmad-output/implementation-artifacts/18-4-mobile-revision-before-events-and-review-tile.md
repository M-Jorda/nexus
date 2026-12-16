# Story 18.4: Mobile — revision before events and the à-revoir tile

Status: done

## Acceptance Criteria
1. Local notification at 18:00 the day before an interview / a correction: "Entretien demain : <titre>" — "3 notions à revoir" (or a nudge when nothing is noted); opens the revision screen. Scheduled with the Epic 17 reminders (exact alarms), from `/revision/upcoming` (re-read with the tasks, on foreground and after a dictation). New switch Réglages → Rappels → "Révisions" (on by default).
2. Revision screen (`/revision/[eventId]`): event title, date/time, the cards to revise (tap → card, "Revue" beside), "Ce n'est pas un entretien / une correction" corrects the kind and closes.
3. Accueil "À revoir" tile under the calendar: next interview/correction within two days with its notion count, ≤ 2 due tasks (check-off), one card to revisit ("Revue"); tile tap → revision (or Mémoire › Tâches); every inner control also a TalkBack action; hidden when empty; pull-to-refresh refreshes it.

## Dev Agent Record
### File List
- apps/mobile/app/revision/[eventId].tsx, src/components/accueil/ReviewTile.tsx, app/(tabs)/index.tsx, app/_layout.tsx
- apps/mobile/src/notifications/reminder-schedule.ts, ReminderSync.tsx, src/lib/reminder-prefs.ts, src/components/settings/RemindersSection.tsx
- apps/mobile/src/api/memoire.api.ts, src/hooks/useMemoire.ts
### Completion Notes
- Revision reminders checked with tsx (TZ Paris, Fri 25 Sept 10:00): correction tomorrow → tonight 18:00; interview 1 Oct → Wed 30 Sept 18:00; interview today → none; switch off → none.
- Typecheck, lint, Metro bundle OK. **No native change in Epic 18** — everything reaches the phone on a Metro reload, no install needed.
