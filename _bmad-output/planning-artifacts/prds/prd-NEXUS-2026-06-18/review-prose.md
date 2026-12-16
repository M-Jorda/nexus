---
title: Prose Review — PRD NEXUS 2026-06-18
reviewer: editorial-review-prose skill
date: 2026-06-18
scope: clarity · concision · terminology consistency · FR readability
---

# Prose Review: prd.md

| Emplacement | Problème | Correction suggérée |
|---|---|---|
| §8 OQ-4 & OQ-5 — résolutions des questions 4 et 5 | Les références **DL-10** et **DL-11** sont opaques : l'identifiant "DL" n'est défini ni dans le Glossaire (§3) ni dans les Assumptions (§9) et ne renvoie à aucun artefact identifiable dans ce document. Le lecteur ne peut pas suivre ces renvois. | Remplacer par des références explicites au sein du PRD — ex. `See FR-2 and A-1` pour OQ-4, et `See FR-5` pour OQ-5 — ou définir "DL" comme convention de renvoi en §0. |
| §4.1, 4.2, 4.3, 4.4, 4.6, 4.7, 4.9 — dernière phrase de chaque bloc **Description** | `"Realizes UJ-x, UJ-y."` est un fragment sans sujet. Le verbe n'a pas d'antécédent grammatical explicite, ce qui rend la phrase techniquement incomplète et potentiellement confuse à la lecture rapide. Problème récurrent dans sept descriptions de features. | Ajouter un sujet minimal : `"This feature realizes UJ-x, UJ-y."` — ou reformuler en une incise : `"(covers UJ-x, UJ-y)"`. |
| §Cross-Cutting NFRs — Security, 2ème phrase | `[ASSUMPTION: local network is trusted.]` est la seule hypothèse du document sans identifiant alphabétique (`A-n`). §0 promet que toutes les hypothèses sont indexées en §9 ; celle-ci est absente de l'index. L'incohérence peut faire croire à une décision validée plutôt qu'à une supposition. | Attribuer l'identifiant **A-8**, insérer `[ASSUMPTION A-8: local network is trusted.]` ici, et ajouter l'entrée correspondante en §9 : `**A-8** (NFR-Security): The local network is assumed trusted; HTTPS is not required in V1.` |
| §4.1 FR-4 — corps du FR | `"Mel can create a Note or Dream entry"` utilise "entry" en minuscule, alors que le Glossaire §3 définit **Entry** (majuscule) comme terme officiel englobant Notes et Dreams. L'incohérence de casse rompt la convention terminologique du document. | `"Mel can create a Note or Dream Entry"` |
| §4.4 — bloc **Description**, 2ème phrase | `"Minimises manual data entry via ingredient search and barcode scanning."` est un fragment : le sujet est absent. Toutes les autres descriptions de features commencent par un sujet explicite. | `"It minimises manual data entry via ingredient search and barcode scanning."` — ou, pour rester cohérent avec le style des autres descriptions : `"The module minimises manual data entry via ingredient search and barcode scanning."` |
