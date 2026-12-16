# Story 17.3: Mobile — Mémoire tab

Status: done

## Story

As Mel, I want a Mémoire tab where I find what the AI filed from my dictations — tasks, knowledge cards, people, places — so that I can use it and correct it.

## Acceptance Criteria

1. Sixth bottom tab "Mémoire" (Accueil · Santé · Sport · Esprit · Mémoire · Menu), icon Library, with sub-tabs Tâches · Fiches · Personnes · Lieux (`?tab=` deep-linkable like the other spaces).
2. Tâches: quick-add field; open tasks by due date with "Aujourd'hui / Demain / jeu. 2 oct. [HH:MM]", overdue in red ("En retard · …"); a 48 dp checkbox beside the row (not nested — TalkBack) checks off / reopens; tap opens a sheet to edit title, date (JJ/MM or Aujourd'hui / Demain / Sans date) and time, or delete; "Voir les tâches faites" toggles the done list. Copy reminds the 18 h / 9 h rule.
3. Fiches: filters Tout · Notions · Blocages and Tout · École · Travail; detail with problem / fix / project / context chips, "Voir la dictée d'origine"; create / edit / delete.
4. Personnes: the offline-first people list (AI-created persons arrive with the remote part); birthday shown as text ("anniv. 14 mars", no emoji — DL-V2-27). The person screen shows the birthday and a "Ce que je sais" facts section.
5. Lieux: list with address and fact count; detail with the address opening the maps app, note, facts; create / edit / delete.
6. Facts (people and places): newest first, tap → source dictation, long-press → delete, add field.
7. "IA" badge on every Item the AI created. Online-first: React Query cache; with no data and no PC, one informational state with "Ouvrir les réglages".

## Dev Agent Record

### File List
- apps/mobile/app/(tabs)/memoire.tsx, (tabs)/_layout.tsx, app/_layout.tsx
- apps/mobile/app/cards/[id].tsx, cards/edit.tsx, places/[id].tsx, places/edit.tsx, people/[id].tsx
- apps/mobile/src/components/memoire/{TasksPane,TaskSheet,CardsPane,PeoplePane,PlacesPane,FactsSection,MemoireBits}.tsx, formStyles.ts
- apps/mobile/src/api/memoire.api.ts, src/hooks/useMemoire.ts (also serves 17.4), src/lib/memoire.ts
- apps/mobile/src/components/ui/Icon.tsx (bug, cake, lightbulb, memory, place, plus, square, tasks, undo)

### Completion Notes
- Typecheck clean; local Metro bundle built. JS-only (no native module). To test on the phone with the Epic 17 APK.
- Person edit/delete already go straight to the API, so AI-created persons (PC only) can be edited; edits don't send `birthday`, which the API keeps (17.1).
