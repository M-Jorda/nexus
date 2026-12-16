# Story 20.3: Mobile — Coach card, review screen, notifications

Status: review (APK built; install only with Mel's permission)

## Acceptance Criteria
1. Accueil "Coach" card at the top of the tiles: this week's review (title + motivation) and up to 2 active alerts (title, tip, "OK" dismisses; a note link opens its note); every control a TalkBack action; hidden when empty.
2. `/coach` screen: the full review (wins, à travailler, conseil, motivation) and the active alerts.
3. Local notification Sunday 19:05 "Ton bilan de la semaine est prêt" (→ /coach), through the reminder scheduler.
4. Trend / note alerts: a background task (expo-background-task, ~30 min, defined in index.js before the router so a headless start finds it) reads /coach and posts at most one alert notification a day, never an alert already seen; alerts shown in the app are marked seen.
5. Réglages → Rappels: "Bilan de la semaine", "Alertes du coach" (on by default).

## Dev Agent Record
### File List
- apps/mobile/index.js (new entry), package.json (main, expo-background-task, expo-task-manager), app.json (plugin)
- apps/mobile/src/notifications/coach-background.ts (new), reminder-schedule.ts, reminders.ts, ReminderSync.tsx
- apps/mobile/src/components/accueil/CoachTile.tsx, app/coach.tsx, app/(tabs)/index.tsx, app/_layout.tsx
- apps/mobile/src/api/memoire.api.ts, src/hooks/useMemoire.ts, src/lib/reminder-prefs.ts, src/components/settings/RemindersSection.tsx
### Completion Notes
- Weekly reminder checked with tsx: Fri 25 10:00 → Sun 27 19:05; Sun 18:00 → same evening; Sun 20:00 → Sun 4 Oct; switch off → none.
- Typecheck, lint, Metro bundle (entry index.js) OK. Native module → APK rebuilt locally; waiting for Mel's go to install.
