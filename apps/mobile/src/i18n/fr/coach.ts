// Rule: every function here declares `: string` (see common.ts).
export const coach = {
  title: 'Coach',
  wins: 'TES RÉUSSITES',
  improve: 'À TRAVAILLER',
  tip: 'TON CONSEIL POUR LA SEMAINE',
  adjust: 'RÉGLAGE — LA VOIE, EAU',
  stepsGoal: (from: string, to: string, average: string): string =>
    `Objectif de pas : ${from} → ${to} (ta moyenne : ${average})`,
  applied: 'Appliqué.',
  apply: 'Appliquer',
  applyLabel: (to: string): string => `Passer l’objectif de pas à ${to}`,
  firstReview: 'Ton premier bilan arrive dimanche à 19 h.',
  alerts: 'ALERTES',
  nothing: 'Rien à signaler : continue comme ça.',
  dismiss: (title: string): string => `Écarter : ${title}`,
  noGemini: 'Pas de réseau, ou aucune clé Gemini (Réglages → IA) : le bilan attendra.',
  reviewFailed: 'Gemini n’a pas pu écrire le bilan. Réessaie.',
  byPhone: 'Écrit par Gemini sur ton téléphone, ton PC étant injoignable.',
  reading: 'Gemini relit ta semaine…',
  writeReview: 'Bilan de la semaine avec Gemini',
  backupLate: 'Sauvegarde en retard',
  backupLateBody: (days: number): string =>
    `NEXUS n’a pas joint ton PC depuis ${days} jours : tes données ne sont que sur le téléphone. Ouvre l’app sur le Wi-Fi de la maison ou avec Tailscale.`,
};
