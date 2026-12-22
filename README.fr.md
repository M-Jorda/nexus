# NEXUS — un « second cerveau » local-first avec de l'IA

[English](README.md) · **Français** · [Español](README.es.md)

Une application Android et son API auto-hébergée : notes et dictée, calendrier, nutrition, entraînement, habitudes et
un jeu de progression, avec une IA qui trie, relie et conseille. Je l'ai construite parce que je voulais un seul outil
pour mon quotidien, et c'est là que j'apprends à livrer des fonctionnalités d'IA qui doivent tenir hors d'une démo.

**[Démo web](https://melchior-jorda.online/nexus)** — données fictives, rien n'est enregistré. L'application complète
est sur Android.

<p>
  <img src="docs/screenshots/health.png" width="260" alt="Écran Santé">
  <img src="docs/screenshots/sport.png" width="260" alt="Écran Sport">
  <img src="docs/screenshots/journey.png" width="260" alt="Écran Parcours">
</p>

| | |
| --- | --- |
| **Cadre** | Projet solo, juin 2026 – présent |
| **Code** | Monorepo TypeScript : app Expo / React Native, API Fastify, paquet partagé |
| **Données** | PostgreSQL (60 modèles Prisma), Redis + BullMQ, Neo4j, SQLite sur le téléphone |
| **IA** | Claude et Gemini, embeddings et recherche, transcription, sorties structurées, actions sur les données |
| **Tests** | 1 094 tests unitaires et d'intégration sur l'API (Vitest) |

## Les problèmes d'ingénierie à regarder

1. **Le téléphone marche sans le serveur.** Tout se lit et s'écrit en local ; les écritures sont mises en file puis
   envoyées à `/api/v1/sync` (clé d'idempotence, dernier écrivain gagnant, suppressions en « tombstones »). Les règles
   communes sont des fonctions pures dans [`packages/types`](packages/types/src).
2. **Un fournisseur d'IA tombera en panne.** Claude répond d'abord ; les erreurs sont classées et Gemini prend le
   relais. Si le serveur est injoignable, le téléphone appelle Gemini lui-même, avec les mêmes consignes, et le serveur
   reprend ensuite ce résultat sans rappeler d'IA ([`services/ai`](apps/api/src/services/ai)).
3. **La sortie d'un modèle n'est pas fiable.** Schéma imposé puis validation ; chaque action de l'assistant est
   annulable, et une suppression ou plus de trois changements attendent un « oui » ; un texte qui invente un nombre est
   rejeté et remplacé par un modèle déterministe.
4. **Recherche réglée sur des mesures.** Le seuil de similarité est passé de 0,55 à 0,70 après avoir constaté que des
   notes sans rapport atteignaient 0,64 ([`rag-service.ts`](apps/api/src/services/rag-service.ts)).
5. **L'application enseigne son propre code.** Chaque soir, une leçon sur un concept tiré des vrais fichiers du dépôt,
   puis des quiz à répétition espacée.
6. **Les bases.** scrypt, JWT avec rafraîchissement, 2FA TOTP chiffrée (AES-256-GCM), limitation de débit, validation
   Zod, travaux d’IA de fond en file d’attente, sauvegardes avec exercice de restauration, tests d'intégration qui refusent
   toute base autre que `_test` (règle ajoutée après qu'un test a effacé de vraies données).

## Ma façon de travailler avec l'IA

Ce projet a été écrit en grande partie avec **Claude Code**. Ma part : décider quoi construire et pourquoi, arbitrer
l'architecture, écrire et trancher les spécifications, tester sur un vrai téléphone et fixer les règles des agents. La
méthode est visible : [`CLAUDE.md`](CLAUDE.md), [`.claude/agents/`](.claude/agents) et
[`_bmad-output/`](_bmad-output) (PRD, architecture, epics, stories, y compris les décisions abandonnées).

**Workflow multi-agents :** Opus relit, Sonnet implémente, Haiku construit. Une session a livré 4 fonctionnalités avec
826/827 tests d'API réussis à ce moment-là, pour environ 27 à 53 % de tokens en moins qu'avec un seul agent (estimation
simulée, non mesurée).

**Un bug d'ancrage à retenir :** une note écrite hors ligne était datée à son arrivée au serveur, et le modèle
planifiait « demain » avec un jour de retard. Les dates relatives d'une note partent désormais du jour où elle a été écrite.

## Ce qui n'est pas fait

- Pas de tests automatisés de l'interface mobile.
- Pas encore de banc d'évaluation pour les fonctionnalités d'IA.
- Pensé pour une personne ou quelques comptes de confiance, pas pour une production multi-clients.

## Lancer le projet

Voir [INSTALLATION.md](INSTALLATION.md) (en anglais). Licence [MIT](LICENSE) © Melchior Jorda. Sources des données :
voir le [README anglais](README.md#credits-and-licence).
