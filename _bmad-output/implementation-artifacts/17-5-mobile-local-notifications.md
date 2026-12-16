# Story 17.5: Mobile — local notifications

Status: done

## Story

As Mel, I want my dated tasks and my friends' birthdays to remind me on the phone, even away from home, so that what I dictated actually serves me (FR-40).

## Acceptance Criteria

1. `expo-notifications` (~56.0.25) with the monochrome adaptive icon and the orange accent; Android channel "Rappels" (high importance; Do Not Disturb respected — no bypass).
2. Schedule (Mel, 2026-09-25): a dated task without a time → 18:00 the day before ("Demain") and 09:00 on the day ("Aujourd'hui"); with a time → at that time; birthdays → 09:00 on the day ("Anniversaire de …"). Only future times; tasks within 60 days; at most 60 scheduled.
3. Scheduled on the phone (fires without the PC), recomputed whenever the open tasks, the people or the switches change (every Mémoire mutation invalidates them), and on return to the foreground. Offline at launch → the previous schedule is kept, not wiped. Only NEXUS's own scheduled notifications are replaced.
4. Permission asked only when there is something to schedule.
5. Tapping a reminder opens Mémoire › Tâches or the person — while running or from a cold start.
6. Réglages → Rappels: "Tâches datées" and "Anniversaires" switches (on by default), stored locally like Apparence.

## Dev Agent Record

### File List
- apps/mobile/src/notifications/reminder-schedule.ts (pure), reminders.ts (native), ReminderSync.tsx
- apps/mobile/src/lib/reminder-prefs.ts, src/store/reminder-prefs.store.ts, src/components/settings/RemindersSection.tsx
- apps/mobile/app/_layout.tsx, app/settings/index.tsx, app.json, package.json (+ pnpm-lock.yaml)

### Completion Notes
- The schedule was run with tsx (TZ=Europe/Paris, now = Fri 25 Sept 10:00) on concrete cases: "jeudi" → Wed 30 18:00 + Thu 1 Oct 09:00; tomorrow 18:30 → 18:30 only; done / undated / today-already-past → none; past birthdays → next year; tasks switch off → birthdays only.
- Typecheck clean; Metro bundle built. Native module → in the Epic 17 APK (built after 17.6), tested on the phone then.
