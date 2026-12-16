# Epic 15: Refonte v2 — navigation & identité (mobile)

Added 2026-09-24 via correct-course (sprint-change-proposal-2026-09-24.md), from the bmad-ux workshop `ux-designs/ux-NEXUS-2026-09-24/` (DESIGN.md + EXPERIENCE.md, final). Mobile only; the web keeps its current identity until its own redesign. No API, schema or sync change.

## Story 15.1: Theme v2 foundation — tokens, appearance, icons, voice
tokens.ts + useTheme on DESIGN.md v2 (dark default, light, follow-phone via a ThemeProvider;
preference in WatermelonDB localStorage); cat* colors removed and their call sites mapped to
neutral / accent; Réglages → Apparence (Sombre · Clair · Comme le téléphone); outline icon
library replacing TabIcon glyphs and emoji; home-screen widgets restyled; "vous" → "tu"
across the app (34 occurrences). App looks v2 everywhere; navigation unchanged yet.

## Story 15.2: Navigation shell — bottom bar, Menu grid, space headers, sync dot
Tabs Accueil · Santé · Sport · Esprit · Menu; Menu grid (Santé, Sport, Esprit, Organisation,
Compte) with "Aller à… ou rechercher" (filters destinations; submit → Esprit → Recherche);
SpaceHeader (title + segmented sub-tabs + SyncDot: green synced · orange syncing · grey
offline); Capture/Habitudes tabs, FAB, SyncStatusBar and Dashboard header icons removed.
Every row of EXPERIENCE.md's surface inventory reachable — used as the story's checklist.
Sport/Esprit spaces may host the existing screens as-is until 15.5–15.7.

## Story 15.3: Accueil — calendar card, Calories, Poids, Montre tiles
Header (date, "Aujourd'hui", sync dot); calendar card (week strip, event dots, today's event,
week highlights); Calories tile (ring = remaining kcal, macro gauges, over goal = "kcal en
trop" in alert); Poids tile (estimated weight, sparkline, delta green toward the Profil goal,
neutral otherwise); Montre tile (steps, sleep, active kcal); each tile a shortcut (DL-V2-15);
independent loading/error per tile; missing-profile / no-data prompts.

## Story 15.4: Workout-progress series and Séances tile
Pure lib computing per-routine series (volume, average e1RM, % since first session) from
local workouts; Séances tile with up to 5 series and the "Vol · Force · %" pill (remembered
between launches, tapping the pill never leaves Accueil); same chart as the Sport
"Volume par séance" card.

## Story 15.5: Santé space — Nutrition · Poids
Nutrition: summary card (ring, Objectif − Aliments + Exercice, "Modifier les objectifs"),
"Ajouter un repas" + "Recettes", MES RECETTES section, meal rows with per-meal "+".
Poids: weigh-ins, estimated weight chart, watch section (content of health/activity.tsx
moved here; the standalone screen removed). Entraînement segment removed from Santé.

## Story 15.6: Sport space — Séances · Progression, exercise catalog on mobile
Séances: "▶ Démarrer une séance", "Volume par séance" card, "CETTE SEMAINE · n SÉANCES" list
with "Refaire"; active session full-screen (bottom bar hidden), restyled. Progression:
exercise list → progression detail (single home, other entry points removed); exercise
catalog management on mobile (add, rename, archive, tracking type, rest) on the existing
exercises API, offline-capable like the rest of training data.

## Story 15.7: Esprit space — Notes · Rêves · Graphe · Recherche
Notes with compose field ("Nouvelle note…" + mic → voice note); Rêves list/detail/new;
Graphe; Recherche; Chat placeholder hidden (future Esprit sub-tab, DL-V2-19). Capture tab
content fully absorbed.

## Story 15.8: Organisation & Compte screens, accessibility and consistency pass
Calendrier, Habitudes (check-in), Personnes, Profil, Réglages (Apparence · Santé connectée ·
Adresse du serveur) restyled under Menu; TalkBack labels (ring, gauges, tiles, pill, sync
dot), 48 dp targets, font scale, contrast spot-check in both modes; final sweep of leftover
old tokens / emoji / "vous"; local Android build tested by Mel.

Full Given/When/Then acceptance criteria are produced by `bmad-create-story` for each story.
