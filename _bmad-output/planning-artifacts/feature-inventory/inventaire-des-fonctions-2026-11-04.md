# Inventaire des fonctions de NEXUS — 2026-11-04

Préparé pour l'alpha (voir la mémoire « Distribution : fr/en/es d'abord »). But : savoir comment découper l'app en fonctions qu'on allume ou qu'on coupe, avant de faire le découpage **et** la traduction en même temps, sur le feu vert de Mel.

- Base : commit `2c65f20`, app mobile (`apps/mobile/src` + `apps/mobile/app`, sans les tests) et API (`apps/api/src`).
- Méthode : chaque fichier mobile est attribué à une fonction (`feature-rules.json`) ; `feature-deps.mjs` lit tous les `import` et compte les liens d'une fonction vers une autre. 486 fichiers, tous classés.
- Relancer : `cd apps/mobile && node ../../_bmad-output/planning-artifacts/feature-inventory/feature-deps.mjs . ../../_bmad-output/planning-artifacts/feature-inventory/feature-rules.json [fonction]` (le nom d'une fonction en plus liste ses liens fichier par fichier).
- Rien n'a été modifié dans le code pour cet inventaire.

## 1. Les fonctions

| Fonction | Ce qu'elle contient | Fichiers | Onglet / écrans | API (routes) | Natif / autorisations propres | Alpha |
|---|---|---|---|---|---|---|
| **socle** | connexion, base locale, synchro, réglages, profil, thème, composants UI, rappels | 78 | Menu, `(auth)`, `settings`, `profile` | auth, users, sync, dashboard | WatermelonDB, notifications, alarmes exactes, secure-store | ✅ |
| **ia** | routage PC/Gemini, Gemini depuis le téléphone | 4 | — | ai | — | ✅ |
| **repas** | repas, aliments, CIQUAL, Open Food Facts, recettes, photo de plat, code-barres, widget nutrition | 38 | Santé → Repas, `nutrition/*` | nutrition, recipes, recipe-drafts | caméra, image-picker, widget | ✅ |
| **poids** | pesées, objectifs, plan de poids, photos de suivi, composition (Renpho) | 19 | Santé → Poids, `health/photos` | weight, review | image-picker | ✅ |
| **energie** | Health Connect, montre, pas, sommeil, FC, dépense, prévision d'énergie | 18 | Santé → Aperçu/Journal, `health/activity` | activity, energy | health.* (16 autorisations), requêtes des apps de montre | ✅ |
| **sport** | séances, exercices, progression, programme, récupération, séries filmées, sorties, minuteur de repos | 85 | Sport, `workouts`, `exercises`, `form-check`, `outings`, `training-profile` | workouts, exercises | expo-video, son de repos (service au premier plan) | plus tard |
| **notes** | notes, 5 genres, tri IA, fiches, mentions, capture | 39 | Notes, `notes/*`, `cards/*` | notes, cards, mentions, facts | — | non |
| **reves** | rêves | 6 | `dreams/*` | dreams | — | non |
| **journal** | journal du jour, « ce que je sais de toi » | 7 | `journal/*` | journal | — | non |
| **memoire** | tâches, personnes, lieux, anniversaires | 30 | `memoire`, `people/*`, `places/*` | tasks, people, places | contacts | non |
| **calendrier** | agenda, événements, signes astro, widgets agenda | 21 | `calendar`, `widget-new-event` | calendar, events | agenda (expo-calendar), widgets | non |
| **cap** | Voies (Terre/Eau/Feu/Vent/Vide), bataille, examen du soir, candidatures, priorités | 30 | Cap, `battle`, `examen`, `socle`, `vent`, `vide`, `applications/*` | battles, practice, void, applications | — | non |
| **habitudes** | habitudes | 9 | `habits/*` | habits | — | non |
| **savoir** | leçons, quiz, révisions, glossaire, Espagne, question flash | 28 | Savoir, `learning/*`, `revision/*` | learning, revision | — | non |
| **assistant** | assistant (actions), chat, recherche | 9 | `assistant`, `chat`, `search` | chat, ai-actions, search | — | à décider (repas par la voix ?) |
| **coach** | coach (bilan, alertes, tendances) | 8 | `coach` | coach | tâche de fond | en partie (repas/poids/énergie) |
| **accueil** | « Aujourd'hui » et ses cartes | 33 | Aujourd'hui | dashboard | — | ✅ (cartes alpha seulement) |
| **dictee** | dictée, dictionnaire, lecture à voix haute, widget capture | 11 | `dictate`, `widget-capture` | (transcription) | micro, reconnaissance vocale, raccourcis | ✅ si dictée des repas |
| **fichiers** | fichiers, partage vers NEXUS, choix de photo | 5 | `files` | files | share-intent | en partie (photo, partage Renpho) |
| **graphe** | graphe des notes | 5 | `graph` | graph | — | non |
| **widgets** | infrastructure commune des widgets | 3 | — | — | widgets Android | widget nutrition seulement |

Côté serveur, tâches planifiées (`apps/api/src/workers/maintenance-worker.ts`, toutes en **Europe/Paris**) : rattrapage horaire, clôture des pratiques 23 h 50 (cap), retraite du Vide le 1er à 9 h (cap), bataille 12 h 05 (cap), tendances du coach 12 h, bilan du dimanche 19 h (coach), relecture des fiches 5 h 10 (notes), tri des notes toutes les 30 min (notes), digest toutes les 30 min (digest). Workers : tri, graphe, transcription, embeddings, chat.

## 2. Qui dépend de qui

Liens entrants (combien d'imports d'autres fonctions arrivent sur chacune, hors socle) — plus le nombre est haut, plus la fonction est difficile à couper :

| Fonction | Liens entrants | Venant de |
|---|---|---|
| memoire | 60 | cap, notes, accueil, calendrier, coach, savoir, rêves, assistant, repas, journal |
| poids | 44 | énergie, accueil, coach, cap, repas, assistant, sport, calendrier |
| ia | 37 | notes, savoir, sport, assistant, coach, poids, cap, journal, repas |
| sport | 32 | accueil, énergie, coach, cap, calendrier, assistant, journal, poids |
| cap | 32 | accueil, notes, coach, savoir, journal, mémoire, calendrier, dictée, assistant, énergie |
| notes | 29 | cap, assistant, dictée, mémoire, coach, accueil, graphe, rêves |
| repas | 28 | énergie, accueil, coach, notes, poids, savoir, mémoire, assistant, calendrier, cap |
| energie | 28 | sport, poids, coach, cap, journal, calendrier, repas, accueil |
| calendrier | 17 | — |
| accueil | 14 | repas, énergie, sport, cap |
| dictee 10 · reves 8 · journal 6 · habitudes 5 · widgets 4 · fichiers 4 · graphe 3 · assistant 3 · savoir 2 | | |

À retenir :
- **Faciles à couper** (presque personne ne les appelle) : savoir, assistant, graphe, habitudes, journal, rêves.
- **La plus emmêlée : mémoire**, à cause des **tâches** (utilisées par cap, notes, calendrier, coach, examen…). Les tâches devront sans doute devenir une fonction à part, voire passer dans le socle.
- **Les rassembleurs** lisent tout le monde : accueil (cap 11, poids 9, sport 9, mémoire 7, repas 5, calendrier 3…), cap/examen (mémoire 17, notes 8, sport 5, poids 4, calendrier 4, habitudes 4, énergie 4), coach (mémoire 5, sport 5, poids 5, énergie 4, cap 3, repas 2, notes 2), assistant (notes 5, poids 4, mémoire 2, calendrier 2, sport 2, rêves, fichiers, repas, cap). Ce sont eux qui empêchent aujourd'hui le « j'enlève l'appel et c'est fini ».

## 3. Le socle, qui ne devrait dépendre de rien

Le socle importe pourtant 10 fonctions, depuis cinq **points d'enregistrement** :

| Point | Ce qu'il connaît | Ce qu'il deviendra |
|---|---|---|
| `src/offline/database.ts`, `schema.ts`, `migrations.ts` | tous les modèles de données | **inchangé** : les tables restent communes (une fonction coupée laisse ses tables vides ; plus sûr pour les mises à jour) |
| `src/offline/local-sync.ts`, `sync-executor.ts`, `store/sync.store.ts` | la synchro table par table | chaque fonction déclare ses tables à synchroniser |
| `src/notifications/ReminderSync.tsx` | rappels de mémoire, calendrier, savoir, cap, sport | chaque fonction déclare ses notifications |
| `src/components/settings/*`, `app/profile.tsx` | sections Health Connect, IA, apparence (repas), widgets | chaque fonction déclare ses sections de réglages |
| `app/_layout.tsx`, `app/(tabs)/_layout.tsx` | écrans et onglets | chaque fonction déclare ses onglets et écrans ; un écran coupé n'est pas monté |

## 4. Couper pour l'alpha (repas + poids + énergie)

Seulement **une vingtaine de liens** sortent de ces trois fonctions vers les autres :

| Lien | Pourquoi | Remède |
|---|---|---|
| repas, énergie, widget nutrition → `lib/accueil.ts` (`frNumber`, `formatQuantity`, `shortDayLabel`, `WEEKDAY_LETTERS`, `dayAndDate`, `formatSleep`, `pastDays`, `todayEnergyDay`) | des outils de mise en forme rangés chez l'accueil | les déplacer dans le socle (`lib/format`) — **et les traduire** (`frNumber` = format des nombres selon la langue) |
| repas → `components/accueil/Ring`, `MacroGauge` | jauges de l'accueil réutilisées | les déplacer dans `components/ui` |
| repas → `hooks/useMemoire` (`useRecipeDrafts`…) | les brouillons de recettes dictées sont rangés dans la mémoire | les déplacer dans repas |
| repas, poids, énergie → `lib/pick-photo` | choix de photo | le déplacer dans le socle |
| énergie → `lib/void-day` (`localDayKey`) | une date locale rangée dans cap | la déplacer dans le socle |
| énergie → `training-format`, modèles de séance (`energy-repo.ts`, `health-sync.ts`) | la dépense compte les séances | « les séances du jour » demandées à sport s'il est allumé, sinon seulement la montre |
| poids → `useTraining` (`BodyCompositionCard`) | « muscle et séries faites » | ligne affichée seulement si sport est allumé |

Natif pour **NEXUS Alpha** (APK à part) : garder caméra, image-picker, micro + reconnaissance vocale (si dictée des repas), Health Connect, notifications, widget nutrition, share-intent (partage Renpho) ; **retirer** contacts, agenda (expo-calendar), expo-video, son de repos au premier plan, widgets agenda/à venir/capture si pas de dictée, raccourcis de dictée.

## 5. Ce que l'inventaire révèle pour la traduction

- Textes : ≈ 1 200 repérés côté mobile (sous-estimé : seuls ceux avec un accent), 140 côté API ; pour l'alpha ≈ 350 (repas 60, santé 127, socle 164).
- Mise en forme française codée en dur : `frNumber`, noms de jours (`WEEKDAY_LETTERS`), `toLocaleDateString('fr-FR', …)` un peu partout.
- Heure de Paris codée en dur dans les tâches planifiées du serveur.
- Base d'aliments CIQUAL (France) embarquée dans `src/data/`.
- Prompts IA écrits en français pour Mel (« Mel » encore dans 64 textes).

## 6. Vitesse de chargement (exigence de Mel)

- Avant le découpage : mesurer le démarrage à froid de NEXUS sur le téléphone de Mel (`adb shell am start -W -S`, plusieurs fois, moyenne) — avec son accord (la mesure ferme et relance l'app : séance ou analyse vidéo en cours interrompue).
- Après chaque étape : même mesure ; une étape qui ralentit se corrige avant la suivante.
- Règles : fiches des fonctions = simple liste lue au démarrage ; traductions intégrées à l'app, seule la langue active chargée, sans attendre le réseau ; pas de bibliothèque de traduction lourde ; une fonction coupée n'est pas chargée du tout.

## 7. Ordre proposé (après le feu vert)

1. Mesure de référence du démarrage.
2. Le cadre : fiches des fonctions + interrupteurs (compilation / compte / serveur) + outil de traduction (fr d'abord, rien ne change à l'écran).
3. Les points d'enregistrement du socle (§ 3).
4. Les fonctions de l'alpha, une par une, découpées **et** traduites (repas, poids, énergie), en défaisant les liens du § 4.
5. Les rassembleurs (accueil, coach, assistant, examen) passent par des « fournisseurs » : chaque fonction allumée leur apporte ses cartes, ses données et ses actions.
6. Les autres fonctions, des plus faciles (savoir, graphe, habitudes, journal, rêves) aux plus emmêlées (cap, notes, mémoire/tâches).
7. L'APK NEXUS Alpha (§ 4, natif) et les fonctions côté serveur.
