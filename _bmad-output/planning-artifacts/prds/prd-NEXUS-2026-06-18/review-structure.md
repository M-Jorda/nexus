---
title: Structural Review — PRD NEXUS
date: 2026-06-18
reviewer: Claude (structural audit)
---

# Structural Review: prd.md

| Section | Problème constaté | Correction suggérée |
|---|---|---|
| §4.1 Quick Capture — FR-4 (Mobile widget) | FR-4 est logiquement un FR de la feature **Calendar** (§4.5) ou une capacité transversale, mais il est placé dans Quick Capture. La duplication est confirmée par FR-18 (Calendar mobile widget) qui traite le même concept widget pour le calendrier — le widget Quick Capture/Dream de FR-4 et le widget Calendar de FR-18 ne sont jamais consolidés dans une section "Cross-feature Widgets". | Soit créer une section §4.10 "Mobile Widgets" regroupant FR-4 et FR-18, soit noter explicitement que FR-4 est le widget générique et FR-18 en est une spécialisation, pour éviter toute ambiguïté d'implémentation. |
| §5 Non-Goals vs §6.2 Out of Scope for MVP | Les deux sections listent les mêmes items (AI chatbot, cloud hosting, external calendar sync, multi-user, push notifications, offline Idea Graph, data export, Japanese module, timeline, dark mode). Répétition intégrale sans valeur ajoutée. | §5 doit expliquer *pourquoi* ces éléments sont exclus (décisions de périmètre stratégiques). §6.2 liste *ce qui sort du MVP* avec la version cible. Si le contenu est identique, fusionner en une seule section ou supprimer §6.2 en faveur d'un tableau avec colonne "Version cible" dans §5. |
| §9 Assumptions Index — numérotation non séquentielle dans le document | Les assumptions apparaissent dans l'ordre A-1, A-2, A-3, A-4, A-5, A-6, A-7 dans §9, mais dans le corps du document elles apparaissent dans l'ordre A-2 (FR-3), A-6 (FR-11), A-3 (FR-19), A-4 (FR-23), A-5 (FR-26), A-1 (FR-2 seulement dans §9). A-1 est référencée dans §9 mais absente du corps des FRs — FR-2 ne porte pas de tag `[ASSUMPTION A-1]`. | Ajouter `[ASSUMPTION A-1]` dans FR-2. Envisager de numéroter les assumptions dans l'ordre d'apparition dans le document (par feature) pour que §9 suive la même séquence de lecture que §4. |
| §8 Open Questions — questions résolues mélangées aux ouvertes | Les questions OQ-4 et OQ-5 sont barrées (résolues) et restent dans la liste active, créant du bruit lors de la lecture et du tri. | Déplacer les questions résolues dans un bloc `### Resolved` séparé à la fin de §8 (ou les supprimer du document et noter la résolution uniquement dans §9 via la référence FR). |
| Cross-Cutting NFRs (section non numérotée, en fin de document) | La section NFRs n'a pas de numéro de section (elle suit §9 sans être §10). Elle est aussi partiellement redondante avec les Consequences de FR-21 (Dashboard load < 2s), FR-20 (Graph ≤ 500 nodes), et FR-26 (Sync < 10s). | Numéroter la section §10 NFRs. Supprimer les doublons de performance dans les NFRs si les Consequences des FRs sont déjà l'emplacement canonique des seuils mesurables — ou noter explicitement que les NFRs sont les seuils *globaux* et les Consequences sont les *tests d'acceptation*. |
