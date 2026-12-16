// Rule: every function here declares `: string` (see common.ts).
import { unit } from '../unit';
export const energie = {
  activity: {
    steps: (n: string): string => `${n} pas`,
    totalKcal: (n: string): string => `${n} kcal au total`,
    activeKcal: (n: string): string => `${n} kcal actives`,
    restingHr: (n: number): string => `FC repos ${n}`,
    sleep: (duration: string): string => `sommeil ${duration}`,
    unreadable: 'Health Connect illisible (autorisations ?).',
    empty:
      'Health Connect ne contient aucune donnée : active le partage dans l’app de ta montre (Mi Fitness, Samsung Health…).',
    pushed: 'Enregistré sur le téléphone et envoyé à NEXUS.',
    local: 'Enregistré sur le téléphone ; ton PC le recevra dès qu’il sera joignable.',
    failed: 'Enregistré sur le téléphone ; envoi impossible (PC injoignable ?).',
    notConnected: 'Lu sur le téléphone. Connecte Health Connect dans les Réglages pour l’envoyer à NEXUS.',
    connected: (last: string | null): string =>
      `Connecté${last ? ` · dernier envoi ${last}` : ' · aucun envoi pour le moment'}`,
    available: 'Disponible, pas encore connecté (Réglages → Santé connectée).',
    notInstalled: "Health Connect n'est pas installé.",
    updateRequired: 'Health Connect doit être mis à jour.',
    unavailable: 'Indisponible dans cette version de l’app.',
    title: 'Données santé',
    reading: 'Lecture…',
    readNow: 'Lire Health Connect maintenant',
    openWatch: 'Ouvrir l’app de la montre (synchro)',
    watchOpened: (app: string): string =>
      `${app} ouvert : attends la synchro de la montre, reviens et touche « Lire Health Connect maintenant ».`,
    noWatch: 'Aucune app de montre trouvée (Mi Fitness, Samsung Health, Garmin Connect, Fitbit, Zepp).',
    onPhone: 'Sur le téléphone (14 jours)',
    noActivity: 'Aucune activité.',
    weighIn: (kg: string): string => `pesée ${kg} ${unit()}`,
    readLog: 'Lectures enregistrées (accueil)',
    readLogHint:
      'Les pas du jour lus dans Health Connect, et ceux gardés sur le téléphone avant et après ; dessous, les pas de chaque application.',
    forced: ' · demandée',
    auto: ' · auto',
    error: (error: string): string => ` · échec : ${error}`,
    readKept: (read: string, before: string, after: string, rows: number): string =>
      ` · lu ${read} · gardé ${before} → ${after}${rows > 1 ? ` · ${rows} lignes pour ce jour !` : ''}`,
    aggregate: (n: string): string => ` · total Health Connect ${n}, doublons retirés`,
    cappedFrom: (n: string): string => ` · ${n} lus, trop pour la distance du jour : ramenés à ta foulée`,
    beforeDuplicates: (n: string): string => ` (${n} avant doublons)`,
    received: 'Reçu par NEXUS (30 jours)',
    signIn: 'Connecte-toi au PC pour voir ce qui a été reçu.',
    loadFailed: 'Impossible de charger (tire pour réessayer).',
    nothing: 'Rien reçu pour le moment.',
  },
  card: {
    missing: {
      heightCm: 'ta taille',
      dateOfBirth: 'ta date de naissance',
      sex: 'ton sexe',
      weighIn: 'une pesée',
    } as Record<string, string>,
    title: 'Poids estimé',
    firstWeighIn: 'Ajoute une pesée ci-dessous pour démarrer l’estimation.',
    completeProfile: (fields: string): string => `Complète ton profil : il manque ${fields}. Toucher pour l'ouvrir.`,
    withSteps: 'avec tes pas',
    withWorkouts: 'avec tes séances',
    weighed: 'PESÉ CE MATIN',
    estimated: 'POIDS ESTIMÉ CE MATIN',
    pace: (kg: string): string => `Ton rythme sur 4 semaines : ${kg} ${unit()} par semaine`,
    tomorrow: (kg: string, margin: string): string => `Demain matin : ${kg} ${unit()} ${margin}`,
    ifGoal: (kcal: string): string => `, si tu finis à ton objectif de ${kcal}`,
    spent: 'Dépense',
    eaten: 'Mangé',
    ongoing: 'en cours',
    balance: 'Bilan',
    tonight: 'ce soir',
    deficit: 'déficit',
    surplus: 'surplus',
    watch: (kcal: string): string => `La montre annonce +${kcal} d’activité.`,
    learned: (kcal: string): string => `Dépense réelle : ${kcal}/j, recalée sur tes pesées.`,
    formula: (reason: string): string => `Dépense calculée par formule. ${reason}`,
    projection: (percent: number, less: boolean): string =>
      `Courbe estimée recalée sur tes pesées : tu dépenses environ ${percent} % ${less ? 'de moins' : 'de plus'} que le calcul.`,
    noSex: 'Sexe non renseigné dans le profil : formule moyenne utilisée.',
    water: (): string =>
      unit() === 'lb'
        ? 'L’eau fait varier le poids de 2 à 4 lb d’un jour à l’autre.'
        : 'L’eau fait varier le poids de 1 à 2 kg d’un jour à l’autre.',
  },
  forecast: {
    shortNight: (hours: string): string => `Nuit courte : ${hours}`,
    goodNight: (hours: string): string => `Bonne nuit : ${hours}`,
    restingHr: (bpm: number): string => `Pouls au repos +${bpm} au-dessus de ton habituel`,
    deficitStreak: (n: number): string => `${n}ᵉ jour de déficit d'affilée`,
    yesterdayDeficit: (kcal: number): string => `Déficit d'hier : −${kcal} kcal`,
    yesterdayLoad: 'Grosse journée active hier',
  },
  watch: {
    title: 'MONTRE',
    signIn: 'Connecte ton PC pour voir les données de ta montre.',
    nothing: 'Rien reçu pour le moment.',
    day: (day: string, steps: string, sleep: string, active: string): string =>
      `${day} : ${steps}, sommeil ${sleep}, ${active} actives`,
    details: 'Détails et synchronisation →',
  },
  diagnostic: {
    androidOnly: 'Android uniquement.',
    module: (present: boolean): string => `Module natif : ${present ? 'présent' : 'absent (APK à réinstaller)'}`,
  },
  links: {
    sessions: (on: string, off: string): string => `Ton énergie les jours avec séance : ${on}/5, contre ${off}/5 sans.`,
    sleep: (on: string, off: string): string =>
      `Ton énergie après une nuit de 7 h ou plus : ${on}/5, contre ${off}/5 après une nuit plus courte.`,
  },
};
