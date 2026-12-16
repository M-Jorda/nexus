# NEXUS Alpha — à faire AVANT de donner un premier code d'invitation

Mel, 2026-11-04 : l'Alpha n'est utilisée que par Mel « jusqu'à nouvel ordre ».
Le jour où un ami reçoit un code (`scripts/invite.ts`), tout ce qui suit doit
être réglé. Le script d'invitation le rappelle à chaque code créé.

## Bloquant

- [ ] **Claude réservé au compte de Mel.** Les relais d'IA du serveur
  (`apps/api/src/routes/ai/json.ts`, `vision.ts`) essaient Claude
  (l'abonnement de Mel) pour TOUS les comptes : repas en photo ou dictés,
  assistant… Les autres comptes doivent aller directement à Gemini, puis
  plus tard à une IA locale ou à leur propre clé Gemini.
- [ ] **Clé Gemini des testeurs** : guide pas à pas pour en créer une, et
  dire clairement que l'offre gratuite de Google peut utiliser les données
  envoyées (repas, poids).
- [ ] **Serveur à soi** (pas le PC de Mel) et l'APK compilée avec son
  adresse (`EXPO_PUBLIC_NEXUS_SERVER`).
- [ ] **`NEXUS_INVITE_SECRET`** posé dans `.env` (sinon dérivé du secret JWT).

## Important

- [ ] RGPD : supprimer et exporter son compte, page de confidentialité.
- [ ] Textes renvoyés par l'API encore en français.
- [ ] Parcours d'un compte tout neuf (profil vide) essayé de bout en bout.
- [ ] Publier l'APK pour la carte « Mise à jour disponible » :
  `uploads/app/latest-alpha.json` + le fichier `.apk`.

## Déjà fait

- Inscription par code (85183b0), carte et notification de mise à jour
  (b9851ab, c9bd6bb), fin de bêta sans blocage (a3c554f ; prolonger :
  `scripts/extend-beta.ts`), gardes-fous, bug et retour, unités, aliments en/es.
