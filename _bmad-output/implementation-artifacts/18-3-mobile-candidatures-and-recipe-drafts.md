# Story 18.3: Mobile — Candidatures and recipe drafts

Status: done

## Acceptance Criteria
1. Mémoire gets a fifth sub-tab "Emplois" (Tâches · Fiches · Emplois · Personnes · Lieux — "Candidatures" would be cut at a fifth of the width): applications by latest activity, with status, next interview and number of notions to revise; "IA" badge; "+ Nouvelle candidature".
2. Application screen: status in one tap (segmented control), role, applied date, notes; interviews (add with JJ/MM + notes, remove); "Notions à revoir" (→ the cards); "Voir la dictée d'origine"; Modifier / Supprimer (interviews go, notions stay in Fiches).
3. Create / edit form: company, role, status, applied date (JJ/MM), notes.
4. Mes recettes shows "Brouillons de l'IA" (with the count of ingredients to complete); a draft opens the regular recipe screen prefilled (name, portions, CIQUAL-matched ingredients with grams); unmatched ingredients listed under "À compléter" to add with the usual ingredient search or dismiss; Enregistrer saves through /recipe-drafts/:id/save (the draft disappears); "Jeter le brouillon".

## Dev Agent Record
### File List
- apps/mobile/src/components/memoire/ApplicationsPane.tsx, src/lib/applications.ts, app/applications/[id].tsx, app/applications/edit.tsx
- apps/mobile/app/(tabs)/memoire.tsx, app/_layout.tsx, app/nutrition/recipe-edit.tsx, app/nutrition/recipes.tsx
- apps/mobile/src/api/memoire.api.ts, src/hooks/useMemoire.ts
### Completion Notes
- Typecheck, lint, Metro bundle OK. JS only — reaches the phone on the next Metro reload (no install).
