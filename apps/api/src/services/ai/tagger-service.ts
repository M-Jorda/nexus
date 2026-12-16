import { franc } from 'franc-min'

// franc returns ISO 639-3; the rest of the system expects 2-letter codes
// (or null). Codes outside this table (including 'und', undetermined) map
// to null rather than leaking a raw ISO 639-3 string into a field the API
// contract documents as 2-letter-or-null.
const ISO_639_3_TO_1: Record<string, string> = {
  fra: 'fr',
  eng: 'en',
  spa: 'es',
  deu: 'de',
  ita: 'it',
  por: 'pt',
  nld: 'nl',
  rus: 'ru',
  cmn: 'zh',
  jpn: 'ja',
  ara: 'ar',
  kor: 'ko',
}

interface CategoryRule {
  tag: string
  keywords: string[]
}

// Keyword-based rules for category tagging in V1 (ARCH-10). Case-insensitive
// substring match; a note may match multiple categories.
const CATEGORY_RULES: CategoryRule[] = [
  {
    tag: 'task',
    keywords: [
      'buy', 'purchase', 'todo', 'to-do', 'remember', 'tomorrow', 'later', 'deadline',
      'finish', 'call', 'email', 'schedule', 'meeting',
      'acheter', 'rappeler', 'demain', 'plus tard', 'tâche', 'terminer', 'appeler',
      'planifier', 'réunion', 'rendez-vous',
    ],
  },
  {
    tag: 'idea',
    keywords: [
      'idea', 'concept', 'what if', 'imagine', 'brainstorm', 'could', 'maybe', 'potential',
      'idée', 'et si', 'imaginer', 'peut-être',
    ],
  },
  {
    tag: 'question',
    keywords: [
      'why', 'how', 'what', 'when', 'where', 'who', '?',
      'pourquoi', 'comment', 'quoi', 'quand', 'où', 'qui',
    ],
  },
]

const FALLBACK_TAG = 'reflection'

// franc's trigram-frequency detection is unreliable on short phrases (e.g.
// "Acheter du pain demain" misdetects as German) regardless of candidate
// restriction — confirmed empirically, not assumed. French and English are
// NEXUS's two primary content languages (NFR-4: French default UI, Mel
// writes in both), so a tiny stopword pre-check resolves the common short-note
// case reliably before falling back to franc for longer or other-language
// content, where trigram statistics have enough signal to work well.
const FR_STOPWORDS = new Set([
  'le', 'la', 'les', 'de', 'du', 'des', 'un', 'une', 'et', 'est', 'pour', 'avec',
  'dans', 'sur', 'ce', 'cette', 'pas', 'plus', 'tard', 'demain', 'acheter', 'rappeler',
])
const EN_STOPWORDS = new Set([
  'the', 'a', 'an', 'to', 'of', 'and', 'is', 'for', 'with', 'in', 'on', 'this',
  'that', 'not', 'buy', 'tomorrow', 'remember',
])

function stopwordScore(words: string[], set: Set<string>): number {
  return words.filter((word) => set.has(word)).length
}

function detectLanguage(content: string): string | null {
  const words = content.toLowerCase().match(/[a-zà-öø-ÿ]+/g) ?? []
  const frScore = stopwordScore(words, FR_STOPWORDS)
  const enScore = stopwordScore(words, EN_STOPWORDS)
  if (frScore > 0 && frScore > enScore) return 'fr'
  if (enScore > 0 && enScore > frScore) return 'en'

  const code = franc(content)
  return ISO_639_3_TO_1[code] ?? null
}

const WORD_CHAR = /[a-zà-öø-ÿ0-9]/
const REGEX_SPECIAL_CHARS = /[.*+?^${}()|[\]\\]/g

// Raw substring matching false-positives on common words ('call' inside
// 'recall', 'how' inside 'show', 'qui' inside 'équipe') — word-boundary
// matching avoids that while still treating multi-word phrases ('to-do',
// 'et si', 'rendez-vous') and punctuation-only keywords ('?') correctly.
function matchesKeyword(lower: string, keyword: string): boolean {
  if (!WORD_CHAR.test(keyword)) {
    return lower.includes(keyword)
  }
  const escaped = keyword.replace(REGEX_SPECIAL_CHARS, '\\$&')
  const boundary = new RegExp(`(?<![a-zà-öø-ÿ0-9])${escaped}(?![a-zà-öø-ÿ0-9])`)
  return boundary.test(lower)
}

function detectTags(content: string): string[] {
  const lower = content.toLowerCase()
  const tags = CATEGORY_RULES.filter((rule) => rule.keywords.some((keyword) => matchesKeyword(lower, keyword))).map(
    (rule) => rule.tag,
  )
  return tags.length > 0 ? tags : [FALLBACK_TAG]
}

export function tagNote(content: string): { language: string | null; tags: string[] } {
  return {
    language: detectLanguage(content),
    tags: detectTags(content),
  }
}
