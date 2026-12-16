# NEXUS — Second Brain Personnel

> Original vision document (June 2026), kept for history. The project has moved since: see [README.md](README.md).
## Documentation Projet — Claude Code CLI

---

## 1. Vision du Projet

**NEXUS** est une application de second brain personnel, auto-hébergée, multilingue et IA-assistée. Elle centralise la mémoire, les habitudes, la santé, et les idées de son utilisateur dans un écosystème sécurisé accessible depuis PC et mobile.

L'objectif est double : usage personnel immédiat, et ouverture future à la famille et aux amis proches (multi-utilisateurs v2+).

---

## 2. Problèmes Résolus

| Problème | Solution NEXUS |
|---|---|
| Mémoires et idées dispersées | Capture rapide unifiée (texte, voix) |
| Manque de suivi des habitudes | Tracker quotidien avec dashboard |
| Suivi nutrition/sport inexistant | Module calories, macros, exercices |
| Rêves oubliés au réveil | Journal de rêves avec capture rapide |
| Idées non connectées entre elles | Graph d'idées interconnectées |
| IA externe = données exposées | LLM local (Ollama) sur VPS perso |

---

## 3. Utilisateurs Cibles

- **v1** : Utilisateur unique (Melchior)
- **v2+** : Multi-utilisateurs (famille, amis proches), chacun avec son espace isolé

---

## 4. Langues Supportées

- Français (primaire)
- Anglais
- Espagnol
- L'interface et l'IA doivent détecter et répondre dans la langue de l'utilisateur

---

## 5. Features — V1 (MVP)

### 5.1 Capture Rapide
- Saisie texte libre (pensées, réflexions, notes)
- **Commande vocale** avec transcription (Speech-to-Text)
- Tagging automatique par l'IA (catégorie détectée)
- Horodatage automatique

### 5.2 Journal de Rêves
- Entrée dédiée avec champs : titre, narration, émotions, symboles
- Capture rapide au réveil (widget mobile)
- Recherche par mots-clés et émotions

### 5.3 Suivi des Habitudes
- Création de habitudes personnalisées (fréquence : quotidienne, hebdomadaire)
- Check-in journalier
- Streak counter
- Vue calendrier (heatmap)

### 5.4 Nutrition & Sport
- Log des repas (aliments, calories, macros : protéines / glucides / lipides)
- Objectifs journaliers configurables
- Log des séances sportives (exercice, sets, reps, durée, notes)
- Résumé journalier

### 5.5 Chatbot IA Local
- Interface de chat intégrée
- IA connectée à toutes les données personnelles (RAG)
- Répond aux questions : "Qu'est-ce que j'ai mangé cette semaine ?", "Quelles habitudes j'ai ratées ?"
- Multilinguisme automatique
- Mode proactif : suggestions, connexions entre idées détectées

### 5.6 Graph d'Idées
- Visualisation des connexions entre notes, rêves, réflexions
- Liens détectés automatiquement par l'IA
- Navigation interactive (zoom, clic pour ouvrir)
- Filtres par type de contenu

### 5.7 Dashboard Global
- Vue synthétique : habitudes du jour, calories, dernières notes, streak
- Widgets configurables
- Accès rapide à la capture

### 5.8 Authentification
- Login sécurisé (JWT + refresh tokens)
- 2FA (TOTP — Google Authenticator compatible)
- Sessions avec expiration
- HTTPS obligatoire (Let's Encrypt)

---

## 6. Features — V2 (Post-MVP)

| Feature | Description |
|---|---|
| Multi-utilisateurs | Comptes isolés, invitations, rôles admin |
| Import de données | Notion, CSV, historiques Claude |
| Rappels & Notifications | Push mobile, proactif IA |
| Mode offline mobile | Sync différée quand réseau disponible |
| Export des données | JSON, PDF, CSV |
| Apprentissage japonais | Module Anki-like intégré |
| Timeline de vie | Vue chronologique de toutes les entrées |
| Analyse de tendances | L'IA détecte des patterns sur le long terme |
| Partage sélectif | Partager une note ou un objectif avec un proche |
| Thèmes visuels | Dark/light mode, personnalisation UI |

---

## 7. Architecture Technique

### 7.1 Vue Globale

```
┌─────────────────────────────────────────────────────┐
│                    CLIENT LAYER                     │
│  ┌─────────────────┐    ┌─────────────────────────┐ │
│  │  Web App (PC)   │    │   Mobile App (iOS/Android)│ │
│  │   Vue.js 3      │    │   React Native / Expo    │ │
│  └────────┬────────┘    └────────────┬────────────┘ │
└───────────┼─────────────────────────┼───────────────┘
            │         HTTPS / WSS     │
┌───────────▼─────────────────────────▼───────────────┐
│                   VPS PERSO                         │
│  ┌──────────────────────────────────────────────┐   │
│  │            API Gateway (Nginx)               │   │
│  │         Rate limiting, SSL termination       │   │
│  └──────────────────────┬───────────────────────┘   │
│                         │                           │
│  ┌──────────────────────▼───────────────────────┐   │
│  │         Backend API (Node.js / Fastify)      │   │
│  │   Auth │ Notes │ Habits │ Nutrition │ Dreams  │   │
│  └──────────────────────┬───────────────────────┘   │
│                         │                           │
│  ┌──────────┐  ┌────────▼────────┐  ┌───────────┐  │
│  │PostgreSQL│  │   LlamaIndex    │  │  Neo4j    │  │
│  │(données) │  │  (RAG Engine)   │  │  (Graph)  │  │
│  └──────────┘  └────────┬────────┘  └───────────┘  │
│                         │                           │
│  ┌──────────────────────▼───────────────────────┐   │
│  │           Ollama (LLM Local)                 │   │
│  │      Mistral / LLaMA 3 — 100% privé          │   │
│  └──────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────┘
```

### 7.2 Stack Technique Détaillée

**Backend**
- Runtime : Node.js
- Framework : Fastify (plus rapide qu'Express, validation native)
- ORM : Prisma (PostgreSQL)
- Auth : JWT (access token 15min + refresh token 7j) + TOTP 2FA
- Validation : Zod
- File uploads : Multer

**Base de données**
- PostgreSQL : données structurées (utilisateurs, habitudes, nutrition, logs)
- Neo4j : graph des connexions entre idées
- Redis : cache sessions, rate limiting

**IA**
- LLM : Ollama (Mistral 7B ou LLaMA 3.1 8B)
- RAG : LlamaIndex (Python) ou LangChain.js
- STT (Speech-to-Text) : Whisper (OpenAI open-source, auto-hébergé)
- Embeddings : nomic-embed-text via Ollama

**Frontend Web**
- Framework : Vue.js 3 + Vite
- UI : Tailwind CSS
- Graph : D3.js (visualisation des connexions)
- Charts : Chart.js (dashboard habitudes, nutrition)
- State : Pinia
- Requêtes : Axios + TanStack Query

**Mobile**
- Framework : React Native + Expo
- Navigation : Expo Router
- STT : expo-speech / react-native-voice
- Widget : Expo Widgets (iOS)
- Notifications : Expo Notifications

**Infrastructure VPS**
- OS : Ubuntu 24 LTS
- Reverse proxy : Nginx
- SSL : Let's Encrypt (Certbot)
- Process manager : PM2
- Containers : Docker + Docker Compose
- CI/CD : GitHub Actions (déploiement auto)

---

## 8. Modèle de Données (Schéma Simplifié)

```
User
├── id, email, passwordHash, totpSecret
├── createdAt, lastLoginAt
└── preferences (langue, objectifs caloriques, etc.)

Note
├── id, userId, content, type (thought/reflection/dream/etc.)
├── tags[], language, createdAt
└── embeddings (vecteur pour RAG)

Dream
├── id, userId, title, narrative
├── emotions[], symbols[], clarity (1-5)
└── createdAt

Habit
├── id, userId, name, frequency, color, icon
└── HabitLog (habitId, date, completed, notes)

NutritionLog
├── id, userId, date
└── NutritionEntry (food, calories, protein, carbs, fat, meal)

WorkoutLog
├── id, userId, date, name
└── WorkoutSet (exercise, sets, reps, weight, duration)

GraphNode (Neo4j)
├── id, type, label, userId
└── Relation → CONNECTED_TO, SIMILAR_TO, REFERENCED_IN
```

---

## 9. Sécurité — Principes

| Couche | Mesure |
|---|---|
| Transport | HTTPS uniquement, HSTS |
| Auth | JWT short-lived + refresh rotation, 2FA TOTP |
| Données | Chiffrement au repos (PostgreSQL + volumes Docker) |
| API | Rate limiting (Redis), validation stricte des inputs |
| Réseau | Firewall UFW (ports 80, 443, 22 seulement) |
| SSH | Clé SSH uniquement, no password auth |
| Secrets | Variables d'environnement (.env, jamais en git) |
| LLM | 100% local, aucune donnée envoyée vers l'extérieur |
| Logs | Pas de données personnelles dans les logs |

---

## 10. Structure du Projet (Monorepo)

```
nexus/
├── apps/
│   ├── api/              # Backend Fastify
│   │   ├── src/
│   │   │   ├── routes/   # notes, habits, nutrition, dreams, auth, ai
│   │   │   ├── services/ # logique métier
│   │   │   ├── plugins/  # auth, db, redis
│   │   │   └── schemas/  # validation Zod
│   │   └── prisma/       # schema.prisma + migrations
│   ├── web/              # Frontend Vue.js
│   │   ├── src/
│   │   │   ├── views/    # pages
│   │   │   ├── components/
│   │   │   ├── stores/   # Pinia
│   │   │   └── composables/
│   └── mobile/           # React Native + Expo
│       └── src/
│           ├── screens/
│           ├── components/
│           └── hooks/
├── packages/
│   └── types/            # Types partagés TypeScript
├── infrastructure/
│   ├── docker-compose.yml
│   ├── nginx/
│   └── scripts/          # deploy, backup, setup VPS
├── .env.example
└── README.md
```

---

## 11. Plan de Développement — Phases

### Phase 0 — Infrastructure (Semaine 1)
- [ ] Louer et configurer le VPS (Ubuntu 24)
- [ ] Setup SSH, UFW, Nginx, Let's Encrypt
- [ ] Installer Docker, Docker Compose, PM2
- [ ] Installer Ollama + modèle Mistral/LLaMA
- [ ] Setup PostgreSQL + Redis dans Docker
- [ ] Initialiser le monorepo (npm workspaces ou pnpm)

### Phase 1 — Auth & Base API (Semaine 2)
- [ ] Schéma Prisma (User + modèles de base)
- [ ] Routes auth (register, login, refresh, logout)
- [ ] 2FA TOTP (génération + vérification)
- [ ] Middleware JWT
- [ ] Tests avec Postman/Bruno

### Phase 2 — Modules de contenu (Semaines 3-4)
- [ ] CRUD Notes (pensées, réflexions)
- [ ] CRUD Rêves
- [ ] CRUD Habitudes + logs
- [ ] CRUD Nutrition + logs
- [ ] CRUD Sport + logs

### Phase 3 — Frontend Web (Semaines 5-6)
- [ ] Setup Vue.js + Tailwind + Pinia
- [ ] Pages : Dashboard, Notes, Rêves, Habitudes, Nutrition, Sport
- [ ] Composants : formulaires, calendriers, heatmap
- [ ] Intégration API

### Phase 4 — IA & Graph (Semaines 7-8)
- [ ] Intégration Whisper (STT)
- [ ] Setup LlamaIndex + embeddings
- [ ] Interface chatbot
- [ ] Setup Neo4j + détection connexions
- [ ] Visualisation D3.js

### Phase 5 — Mobile (Semaines 9-11)
- [ ] Setup Expo + navigation
- [ ] Écrans principaux (Dashboard, capture rapide)
- [ ] Commande vocale
- [ ] Widget iOS (capture rapide)
- [ ] Build + test sur device

### Phase 6 — Polish & Deploy (Semaine 12)
- [ ] GitHub Actions (CI/CD)
- [ ] Backups automatiques PostgreSQL
- [ ] Monitoring basique (Uptime Kuma)
- [ ] Documentation API (Swagger)

---

## 12. Conventions de Code

- **Language** : TypeScript partout (strict mode)
- **Style** : ESLint + Prettier
- **Git** : Conventional Commits (`feat:`, `fix:`, `chore:`)
- **Branches** : `main` (prod) → `dev` → `feature/xxx`
- **Variables d'env** : préfixées `NEXUS_`
- **API REST** : versionné `/api/v1/...`
- **Erreurs** : format unifié `{ error: string, code: string, statusCode: number }`

---

## 13. Endpoints API Principaux (v1)

```
POST   /api/v1/auth/register
POST   /api/v1/auth/login
POST   /api/v1/auth/refresh
POST   /api/v1/auth/2fa/setup
POST   /api/v1/auth/2fa/verify

GET    /api/v1/notes
POST   /api/v1/notes
GET    /api/v1/notes/:id
PUT    /api/v1/notes/:id
DELETE /api/v1/notes/:id

GET    /api/v1/dreams
POST   /api/v1/dreams
GET    /api/v1/habits
POST   /api/v1/habits
POST   /api/v1/habits/:id/log

GET    /api/v1/nutrition/logs
POST   /api/v1/nutrition/entries
GET    /api/v1/workouts
POST   /api/v1/workouts

POST   /api/v1/ai/chat
POST   /api/v1/ai/transcribe
GET    /api/v1/graph/nodes
GET    /api/v1/dashboard/summary
```

---

## 14. Notes pour Claude Code

- Commencer par la **Phase 0** et la **Phase 1** avant tout frontend
- Ne jamais stocker de secrets dans le code source
- Chaque route doit avoir validation Zod + gestion d'erreur
- Les embeddings sont générés côté API à chaque création/modification de note
- Le graph Neo4j est mis à jour en background (job asynchrone), pas en temps réel
- Whisper tourne en local sur le VPS, le fichier audio n'est jamais stocké
- Mobile et Web partagent les mêmes endpoints API — pas de logique dupliquée
- Prévoir des seeds de données de test pour le développement