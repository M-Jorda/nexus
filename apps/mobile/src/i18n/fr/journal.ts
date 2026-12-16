// Rule: every function here declares `: string` (see common.ts).
export const journal = {
  intro: (day: number, total: number): string => `Présentation · jour ${day} sur ${total}`,
  weekAgo: 'Il y a une semaine',
  monthAgo: 'Il y a un mois',
  yearAgo: 'Il y a un an',
  mood: 'TON HUMEUR',
  moodLabel: (value: number): string => `Humeur ${value} sur 5`,
  preparing: 'Claude prépare tes questions…',
  notAdapted: 'Questions du thème : pas de réseau, l’IA n’a pas pu les adapter à ta journée.',
  answerPlaceholder: 'Écris ou dicte avec le micro du clavier…',
  examenLabel: 'Ta réponse à l’examen du soir, ouvrir la note',
  examen: '🌙 TON EXAMEN DU SOIR',
  free: 'Écris librement',
  freePlaceholder: 'Ce qui te vient, sans filtre.',
  freeLabel: 'Écriture libre',
  thatDay: 'CE JOUR-LÀ',
  profileLink: 'Ce que je sais de toi ›',
  profileHint:
    'Claude l’écrit à partir de ton journal, sur ton PC uniquement. Corrige ce qui est faux : il en tiendra compte. Ce n’est pas un avis de psychologue, seulement ce que tes pages laissent voir.',
  profileAway: 'Le PC n’est pas joignable : voici la dernière fiche lue. Elle se corrige quand il revient.',
  profileEmpty: 'Rien encore : la fiche naît de ta semaine de présentation, puis grandit avec tes pages.',
  profileLabel: 'Ce que je sais de toi',
  profilePlaceholder: 'Tu peux aussi l’écrire toi-même.',
  saveCorrections: 'Enregistrer mes corrections',
  rereading: 'Claude relit ton journal…',
  update: 'Mettre à jour avec Claude',
  unavailable: 'Claude n’est pas disponible sur le PC pour l’instant : réessaie plus tard.',
  // The themes of @nexus/types (journal.ts), by key: shown in the app's language.
  themes: {
    intentions: {
      title: 'Intentions',
      questions: [
        'Qu’attends-tu de cette semaine ?',
        'Qu’est-ce qui compte le plus pour toi ces jours-ci ?',
        'Une chose que tu veux faire différemment cette semaine ?',
      ],
    },
    relations: {
      title: 'Relations',
      questions: [
        'Qui a compté pour toi aujourd’hui ?',
        'Une conversation qui t’a marqué l’esprit ?',
        'Qu’aimerais-tu dire à quelqu’un sans oser ?',
      ],
    },
    body: {
      title: 'Corps et énergie',
      questions: [
        'Comment va ton corps aujourd’hui ?',
        'Sommeil, sport, alimentation : qu’est-ce qui t’aide en ce moment ?',
        'Qu’est-ce qui t’a pris de l’énergie cette semaine ?',
      ],
    },
    work: {
      title: 'Travail et projets',
      questions: [
        'Qu’est-ce qui avance dans tes projets ?',
        'Qu’est-ce qui bloque, et pourquoi d’après toi ?',
        'Qu’est-ce que tu remets à plus tard ?',
      ],
    },
    emotions: {
      title: 'Émotions',
      questions: [
        'Une émotion forte cette semaine ? D’où venait-elle ?',
        'Qu’est-ce qui t’occupe l’esprit en ce moment ?',
        'Quel moment de la semaine t’a le plus ressemblé ? Raconte-le.',
      ],
    },
    pleasure: {
      title: 'Plaisir et découverte',
      questions: [
        'Qu’est-ce qui t’a fait du bien cette semaine ?',
        'Une découverte récente : un lieu, un livre, une idée ?',
        'Une envie à t’accorder bientôt ?',
      ],
    },
    review: {
      title: 'Bilan',
      questions: [
        'Ce que tu gardes de cette semaine ?',
        'Ce que tu changes la semaine prochaine ?',
        'Le moment de la semaine que tu veux retenir ?',
      ],
    },
    'intro-story': {
      title: 'Présentation — ton histoire',
      questions: [
        'Présente-toi comme à quelqu’un que tu rencontres et qui t’intéresse.',
        'Quels moments de ta vie ont le plus compté dans ce que tu es ?',
        'Qu’est-ce que les gens ignorent souvent de toi ?',
      ],
    },
    'intro-values': {
      title: 'Présentation — tes valeurs',
      questions: [
        'Qu’est-ce qui est vraiment important pour toi ?',
        'Qu’est-ce qui te met en colère, et que dit-elle de tes valeurs ?',
        'Une décision que tu referais sans hésiter, et pourquoi ?',
      ],
    },
    'intro-stress': {
      title: 'Présentation — stress et ressources',
      questions: [
        'Qu’est-ce qui te stresse le plus en ce moment ?',
        'Qu’est-ce qui te ressource vraiment ?',
        'Comment réagis-tu quand ça ne va pas ? Et qu’est-ce qui t’aide alors ?',
      ],
    },
    'intro-dreams': {
      title: 'Présentation — tes rêves',
      questions: [
        'Où aimerais-tu en être dans un an ? Dans cinq ans ?',
        'Qu’est-ce que tu ferais si tu ne pouvais pas échouer ?',
        'Un rêve que tu as laissé de côté ?',
      ],
    },
    'intro-habits': {
      title: 'Présentation — tes habitudes',
      questions: [
        'À quoi ressemble une bonne journée pour toi ?',
        'Une habitude qui te fait du bien, une autre que tu aimerais changer ?',
        'Quand es-tu le plus efficace, et le moins ?',
      ],
    },
    'intro-people': {
      title: 'Présentation — tes proches',
      questions: [
        'Qui compte le plus dans ta vie aujourd’hui ?',
        'De qui aimerais-tu te rapprocher ?',
        'Qu’apprécies-tu chez les gens qui t’entourent ?',
      ],
    },
    'intro-voice': {
      title: 'Présentation — comment te parler',
      questions: [
        'Comment aimes-tu qu’on te parle quand ça va mal : doucement, franchement, avec humour ?',
        'Qu’attends-tu de ce journal ?',
        'Relis ta semaine : qu’est-ce qui te surprend ?',
      ],
    },
  },
};
