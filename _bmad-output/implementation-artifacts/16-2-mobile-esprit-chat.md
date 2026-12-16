# Story 16.2: Mobile — Esprit → Chat

Status: done

## Story

As Mel, I want to ask questions about my notes, meals and workouts from Esprit, so that I get answers grounded in what I actually noted and did.

## Acceptance Criteria

1. Esprit gets a fifth sub-tab "Chat" (Notes · Rêves · Graphe · Recherche · Chat — DL-V2-19); the `/chat` route renders the same pane for deep links.
2. A compose-field-style input ("Pose une question sur tes notes, repas, séances…") with a 48 dp send button (disabled while empty or while an answer is pending); the keyboard's send key also submits.
3. The current question shows "Je réfléchis…" while pending (polled every 1.5 s), then the answer (selectable) and its numbered sources — tapping a source opens the note (or, for old answers, the dream).
4. A failed answer shows the French message stored by the API (e.g. "Limite de l'IA atteinte, réessaie dans un moment."); older failures carrying Ollama's English error show "La réponse n'a pas pu être générée."
5. History of past questions as EntryRows (failed → alert icon, pending → "…"); tapping one reopens it.
6. Offline (no PC configured, or the history request fails): one informational state with "Ouvrir les réglages", same as Esprit → Graphe. "tu" copy throughout.

## Dev Agent Record

### File List
- apps/mobile/src/components/esprit/ChatPane.tsx (new)
- apps/mobile/app/(tabs)/esprit.tsx, apps/mobile/app/chat.tsx
- apps/mobile/src/components/ui/Icon.tsx (`send` icon)

### Completion Notes
- Typecheck clean; local Metro bundle (export:embed, android) built. JS-only: visible after a Metro reload, no APK rebuild. To be checked on Mel's phone with the next device test (batched with Epic 17 to avoid disturbing Mel).
