# Epic 18: La boucle d'habitude — ce qui revient au bon moment

Added 2026-09-25 (sprint-change-proposal-2026-09-25-habit-loop-2.md).

## Story 18.1: API — job applications and recipe drafts from dictation
Prisma: JobApplication (company, role, status applied|interview|offer|rejected, appliedAt, notes, origin, sourceNoteId), JobInterview (applicationId, date, notes), Card.applicationId (notions stumbled on in an interview); RecipeDraft (name, portions, ingredients JSON with CIQUAL match or flagged unmatched, origin, sourceNoteId). Sort extension: applications (a later dictation about the same company updates it — status, new interview, notions as cards linked to it) and recipe drafts (ingredients matched on CIQUAL by name); AiAction for each write, undo included (update_application restores the snapshot). REST: /applications CRUD (+ interviews), /recipe-drafts (list, get, save-as-recipe, delete). Tests on nexus_test, Gemini mocked.

## Story 18.2: API — resurfacing: event kind, revision, à revoir
EventKind stored server-side (EventMeta: eventId, kind, source rule|user), inferred by rules from title/description on event create/update/sync; PUT /events/:id/kind. GET /revision/upcoming (interview/correction Events in the next 14 days with their revision item count), GET /revision/:eventId (interview: matching application's notions, then other interview notions; correction: school stumbles then school notions; 8 max). GET /review (≤ 2 due/overdue open tasks + one card, least recently reviewed); POST /cards/:id/reviewed (Card.reviewedAt). Tests.

## Story 18.3: Mobile — Candidatures and recipe drafts
Mémoire gets a fifth sub-tab "Candidatures": list by status, detail (role, dates, interviews, notions → cards, status change, original dictation), manual create/edit. Santé → Nutrition → Mes recettes shows "Brouillons de l'IA": review (names, grams, CIQUAL values; unmatched flagged, searchable), save as a recipe, or discard.

## Story 18.4: Mobile — revision before events and the à-revoir tile
Local notification at 18:00 the day before an interview/correction ("Entretien Acme demain — 3 notions à revoir") via the Epic 17 reminder scheduler (upcoming revisions fetched with the tasks); revision screen (the list, each card opens, "Ce n'est pas un entretien / une correction" corrects the kind). Accueil: "À revoir" tile (due tasks + a card to revisit, "revue" button), hidden when empty.
