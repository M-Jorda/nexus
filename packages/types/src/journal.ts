// Mel, 2026-10-06 — the journal's themes: one per weekday, the same each
// week; the first seven pages are an introduction instead (Mel presents
// themself, the PC's Claude learns who Mel is). The questions here are the
// ones used without the PC; with it, Claude writes them from the theme and
// the day. No gendered agreement referring to Mel.

export interface JournalTheme {
  key: string
  title: string
  questions: string[]
}

// ISO weekday: 1 = Monday … 7 = Sunday.
export const JOURNAL_THEMES: Record<1 | 2 | 3 | 4 | 5 | 6 | 7, JournalTheme> = {
  1: {
    key: 'intentions',
    title: 'Intentions',
    questions: [
      "Qu'attends-tu de cette semaine ?",
      "Qu'est-ce qui compte le plus pour toi ces jours-ci ?",
      'Une chose que tu veux faire différemment cette semaine ?',
    ],
  },
  2: {
    key: 'relations',
    title: 'Relations',
    questions: [
      "Qui a compté pour toi aujourd'hui ?",
      "Une conversation qui t'a marqué l'esprit ?",
      "Qu'aimerais-tu dire à quelqu'un sans oser ?",
    ],
  },
  3: {
    key: 'body',
    title: 'Corps et énergie',
    questions: [
      "Comment va ton corps aujourd'hui ?",
      "Sommeil, sport, alimentation : qu'est-ce qui t'aide en ce moment ?",
      "Qu'est-ce qui t'a pris de l'énergie cette semaine ?",
    ],
  },
  4: {
    key: 'work',
    title: 'Travail et projets',
    questions: [
      "Qu'est-ce qui avance dans tes projets ?",
      "Qu'est-ce qui bloque, et pourquoi d'après toi ?",
      "Qu'est-ce que tu remets à plus tard ?",
    ],
  },
  5: {
    key: 'emotions',
    title: 'Émotions',
    questions: [
      'Une émotion forte cette semaine ? D’où venait-elle ?',
      "Qu'est-ce qui t'occupe l'esprit en ce moment ?",
      'Quel moment de la semaine t’a le plus ressemblé ? Raconte-le.',
    ],
  },
  6: {
    key: 'pleasure',
    title: 'Plaisir et découverte',
    questions: [
      "Qu'est-ce qui t'a fait du bien cette semaine ?",
      'Une découverte récente : un lieu, un livre, une idée ?',
      "Une envie à t'accorder bientôt ?",
    ],
  },
  7: {
    key: 'review',
    title: 'Bilan',
    questions: [
      'Ce que tu gardes de cette semaine ?',
      'Ce que tu changes la semaine prochaine ?',
      'Le moment de la semaine que tu veux retenir ?',
    ],
  },
}

// The first seven pages: Mel presents themself.
export const JOURNAL_INTRO: JournalTheme[] = [
  {
    key: 'intro-story',
    title: 'Présentation — ton histoire',
    questions: [
      'Présente-toi comme à quelqu’un que tu rencontres et qui t’intéresse.',
      'Quels moments de ta vie ont le plus compté dans ce que tu es ?',
      "Qu'est-ce que les gens ignorent souvent de toi ?",
    ],
  },
  {
    key: 'intro-values',
    title: 'Présentation — tes valeurs',
    questions: [
      "Qu'est-ce qui est vraiment important pour toi ?",
      "Qu'est-ce qui te met en colère, et que dit-elle de tes valeurs ?",
      'Une décision que tu referais sans hésiter, et pourquoi ?',
    ],
  },
  {
    key: 'intro-stress',
    title: 'Présentation — stress et ressources',
    questions: [
      "Qu'est-ce qui te stresse le plus en ce moment ?",
      "Qu'est-ce qui te ressource vraiment ?",
      'Comment réagis-tu quand ça ne va pas ? Et qu’est-ce qui t’aide alors ?',
    ],
  },
  {
    key: 'intro-dreams',
    title: 'Présentation — tes rêves',
    questions: [
      'Où aimerais-tu en être dans un an ? Dans cinq ans ?',
      "Qu'est-ce que tu ferais si tu ne pouvais pas échouer ?",
      'Un rêve que tu as laissé de côté ?',
    ],
  },
  {
    key: 'intro-habits',
    title: 'Présentation — tes habitudes',
    questions: [
      'À quoi ressemble une bonne journée pour toi ?',
      'Une habitude qui te fait du bien, une autre que tu aimerais changer ?',
      'Quand es-tu le plus efficace, et le moins ?',
    ],
  },
  {
    key: 'intro-people',
    title: 'Présentation — tes proches',
    questions: [
      'Qui compte le plus dans ta vie aujourd’hui ?',
      'De qui aimerais-tu te rapprocher ?',
      'Qu’apprécies-tu chez les gens qui t’entourent ?',
    ],
  },
  {
    key: 'intro-voice',
    title: 'Présentation — comment te parler',
    questions: [
      'Comment aimes-tu qu’on te parle quand ça va mal : doucement, franchement, avec humour ?',
      "Qu'attends-tu de ce journal ?",
      'Relis ta semaine : qu’est-ce qui te surprend ?',
    ],
  },
]

export const MOOD_EMOJIS = ['😣', '😕', '😐', '🙂', '😄'] as const

// The theme of a page: the introduction while fewer than seven pages were
// written before it, then the weekday's.
export function journalThemeFor(date: string, pagesBefore: number): JournalTheme {
  if (pagesBefore < JOURNAL_INTRO.length) return JOURNAL_INTRO[pagesBefore]!
  const weekday = ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1
  return JOURNAL_THEMES[weekday as 1 | 2 | 3 | 4 | 5 | 6 | 7]
}
