# Story 17.4: Mobile — Esprit → Journal

Status: done

## Story

As Mel, I want to see everything the AI did with my dictations and undo any of it in one tap, so that I can trust it with "full powers" (FR-42).

## Acceptance Criteria

1. Esprit segments: Notes · Rêves · Graphe · Chat · Journal. Recherche leaves the segments (six don't fit) but stays reachable from the header's search button and `?tab=recherche` links; no segment is highlighted while it is open.
2. Journal lists AI actions newest first, grouped by dictation: the header quotes the note's first words (tap → the note; "Dictée supprimée" when gone) with its time.
3. Each action shows its French summary ("Tâche : Envoyer le CV à Acme (jeu. 1 oct.)", "Julie Martin : Part à Lyon en mars"…) and a 48 dp "Annuler" beside it (not nested); tapping the row opens the Item (task → Mémoire › Tâches, card, person, place).
4. Undo is one tap, except undoing a created person or place — which removes the card and everything attached — asks first. An undone action stays in the list, struck through, labelled "annulé", without an undo button.
5. Online-first; with no data and no PC, the Mémoire offline state.

## Dev Agent Record

### File List
- apps/mobile/src/components/esprit/JournalPane.tsx (new), apps/mobile/app/(tabs)/esprit.tsx
- (hooks from 17.3: useAiActions / useUndoAiAction)

### Completion Notes
- Typecheck clean; local Metro bundle built. JS-only. No pending-confirmation UI: nothing in this epic creates one (17.2 is additive only).
