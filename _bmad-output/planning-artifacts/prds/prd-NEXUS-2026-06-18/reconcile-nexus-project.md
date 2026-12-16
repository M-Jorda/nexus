# Réconciliation — NEXUS_project.md vs PRD + Addendum

*Source : `NEXUS_project.md` | Cible : `prd.md` + `addendum.md` | Date : 2026-06-18*

---

## Gaps identifiés

### GAP-1 — Chatbot IA / RAG : fonctionnalité fonctionnelle non positionnée

**Source (§5.5)** : Le chatbot IA est listé comme feature V1 à part entière, avec des exemples d'usage concrets ("Qu'est-ce que j'ai mangé cette semaine ?", "Quelles habitudes j'ai ratées ?"), un mode proactif (suggestions, connexions entre idées), et le multilinguisme automatique.

**PRD** : Le chatbot est explicitement marqué Non-Goal V1 (§5, §6.2) et renvoyé à V1.5. L'addendum le confirme.

**Problème** : La source ne positionne pas le chatbot en V2+ — elle le place en V1. Le PRD a pris une décision de dépriorisation (justifiée, cohérente avec la complexité RAG), mais **aucun non-goal dans le PRD ne mentionne le mode proactif de l'IA** (suggestions automatiques, détection de connexions entre idées via le LLM). Ces deux sous-fonctions du chatbot pourraient être attendues dans le périmètre V1.5 et méritent d'être nommées explicitement dans les non-goals ou en open question.

**Action recommandée** : Ajouter dans §5 (Non-Goals) : "Mode proactif IA (suggestions automatiques, détection de patterns via LLM) → V1.5 avec le chatbot RAG."

---

### GAP-2 — Multilinguisme : détection automatique de langue absent du PRD

**Source (§4, §5.5)** : "L'interface et l'IA doivent détecter et répondre dans la langue de l'utilisateur." La détection est automatique, pas seulement configurable.

**PRD (NFR Multilingual)** : "UI language is configurable per session (French default). Entry content may be in any language." — La formulation parle de configuration manuelle par session, pas de détection automatique.

**Problème** : La source spécifie une détection automatique de langue (pour l'IA et l'interface). La contrainte fonctionnelle de détection auto est absente du PRD. Dans le contexte V1 sans chatbot, cela se réduit à la détection de langue des entrées de contenu (pour le tagger FR-3 et les recherches FR-6), qui n'est pas couverte.

**Action recommandée** : Préciser dans FR-3 ou dans le NFR Multilingue : "Le système détecte automatiquement la langue du contenu saisi (pour le tagging et la recherche) ; la langue de l'interface est sélectionnable manuellement."

---

### GAP-3 — Dashboard : widgets configurables non reflétés

**Source (§5.7)** : "Widgets configurables" est une exigence explicite du Dashboard.

**PRD (FR-21, FR-22)** : Le Dashboard est décrit avec des widgets fixes (habitudes, événements, notes, nutrition, streaks). Aucune mention de configurabilité ou de personnalisation de l'ordre/visibilité des widgets.

**Problème** : La source considère la configurabilité des widgets comme une feature V1. Le PRD ignore ce point sans le déplacer en V2 ni le marquer non-goal. Gap fonctionnel silencieux.

**Action recommandée** : Soit ajouter un FR-21b "Mel peut masquer ou réordonner les widgets du Dashboard", soit déplacer explicitement en Non-Goal V2 ("Dashboard widget customisation → V2").

---

### GAP-4 — Sécurité : chiffrement au repos absent des NFRs

**Source (§9)** : "Chiffrement au repos (PostgreSQL + volumes Docker)" est listée comme mesure de sécurité explicite, au même niveau que JWT et 2FA.

**PRD (Cross-Cutting NFRs §Security)** : Seuls HTTPS (non requis en V1), JWT et 2FA sont mentionnés. Le chiffrement des données au repos n'apparaît ni dans les NFRs ni dans l'addendum (qui ne couvre pas la sécurité infra).

**Problème** : Contrainte de sécurité fonctionnelle (données au repos) absente du PRD et de l'addendum. Sur un PC personnel, c'est une décision active (volumes Docker chiffrés, PostgreSQL encryption) qui doit être tracée comme exigence ou décision explicite.

**Action recommandée** : Ajouter dans §Cross-Cutting NFRs Security : "Données au repos chiffrées (volumes Docker + base PostgreSQL). [ASSUMPTION : chiffrement au niveau OS ou volume — à confirmer en architecture.]"

---

### GAP-5 — Notes : capacité d'édition post-création non spécifiée

**Source (§13, API)** : `PUT /api/v1/notes/:id` est présent, impliquant que les notes sont éditables.

**PRD (FR-1, FR-3)** : Les FRs de Quick Capture décrivent uniquement la création. Aucun FR ne couvre l'édition ou la suppression d'une Note après sauvegarde. Le glossary définit Note comme une Entry, mais les conséquences testables ne mentionnent pas d'édition.

**Note** : FR-12 (Meal Entries) et FR-13 (Workout) mentionnent explicitement l'édition/suppression. Ce gap est une incohérence de couverture entre modules, pas un choix délibéré.

**Action recommandée** : Ajouter dans §4.1 : "FR-1b : Mel peut éditer ou supprimer une Note après sauvegarde."

---

## Non-gaps (exclus selon les règles)

- Stack technique (Node.js, Fastify, Vue.js, Expo, Neo4j…) → addendum ✓
- Phases de développement (§11 source) → epics/architecture ✓
- Conventions de code (§12 source) → addendum ✓
- Endpoints API (§13 source) → addendum ✓
- Features V2+ (multi-users, export, dark mode, Japanese module…) → non-goals PRD ✓
