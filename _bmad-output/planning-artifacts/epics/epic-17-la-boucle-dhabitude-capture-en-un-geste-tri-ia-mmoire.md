# Epic 17: La boucle d'habitude — capture en un geste, tri IA, Mémoire

Added 2026-09-25 via correct-course (sprint-change-proposal-2026-09-25-habit-loop.md). Mel's decisions: types = tasks, person facts + places, knowledge cards + coding stumbles; dictation stops only on Stop; undated-time tasks notify 18:00 the day before and 09:00 on the day; new main tab "Mémoire"; AI log in Esprit. Mémoire data is online-first in this epic.

## Story 17.1: API — Mémoire data model and AI activity log
Prisma models Task (title, dueDate, dueTime, doneAt, sourceNoteId, origin ai|user), Place (name, address, note), Fact (subject person|place, text, sourceNoteId, origin), Card (kind notion|stumble, title, body, problem, fix, project, context school|work), Person.birthday (MM-DD), Note.sortedAt, AiAction (action, entity, summary, snapshot for undo, status applied|undone|pending_confirmation, sourceNoteId); migration via `prisma migrate diff` + `migrate deploy`; REST CRUD for tasks/places/facts/cards, `GET /ai-actions`, `POST /ai-actions/:id/undo` (restores the exact prior state); user-scoped everywhere; tests on nexus_test.

## Story 17.2: API — AI sorting of notes and dictations
A `sort-note` BullMQ job after a note's final content exists (text note created, transcription done, synced note); Gemini generateContent with a JSON response schema → validated with zod → creates Tasks (relative dates resolved against the note's date, Europe/Paris), Facts on existing Persons (accent/case-insensitive name match) or new Persons, Places, Cards; each write logged as an AiAction; never edits the note; idempotent per note (sortedAt); quota → retry, never dropped; birthdays → Person.birthday. Tests with mocked Gemini.

## Story 17.3: Mobile — Mémoire tab
Sixth bottom tab "Mémoire" (Accueil · Santé · Sport · Esprit · Mémoire · Menu) with sub-tabs Tâches · Fiches · Personnes · Lieux: open/done tasks with due dates, check-off, add/edit/delete; cards filtered notions / blocages and école / travail, detail with the original dictation one tap away; person cards list facts newest first; places list + detail. "Créé par l'IA" marker. Online-first with a clear offline state.

## Story 17.4: Mobile — Esprit → Journal
Esprit segments become Notes · Rêves · Graphe · Chat · Journal (Recherche via the header icon). "Ce que l'IA a fait": AI actions newest first, grouped by dictation, each with "Annuler" (one tap; the action then shows "annulé"). Pending confirmations (destructive actions, FR-42) can be accepted or refused from the same list.

## Story 17.5: Mobile — local notifications
expo-notifications; dated tasks notify 18:00 the day before and 09:00 on the day when no time was said, or at the time said; birthdays at 09:00; scheduled on the phone from the tasks/persons fetched (rescheduled on app start/foreground and after changes); tap opens the task; one toggle per kind in Réglages; respects Do Not Disturb.

## Story 17.6: Mobile — one-gesture dictation
A full-screen dictation route (`nexus://dictate`) that starts recording at once and stops only on Stop, then saves through the existing voice-note pipeline (offline audio queue); reached from a Quick Settings tile "Note NEXUS", a static app shortcut "Dicter une note", and the home-screen widget turned one-press record. Local config plugin for the tile + shortcut. One local APK build; Mel tests on device (and tries "Ok Google, ouvre Dicter une note").

Full Given/When/Then acceptance criteria are produced by `bmad-create-story` for each story.
