// Mel, 2026-11-12 — « un Kinder Bueno : 1 barre, 2 barres, pas 100 g ; un
// oignon : petit, moyen, gros — sans tout peser ». A food's portions, so one
// tap logs « 2 barres » or « 1 oignon moyen »:
// - a packaged product: its own serving, as Open Food Facts gives it
//   (serving_size « 2 barres (43 g) », serving_quantity 43) — one unit of it;
// - a fruit, a vegetable, an egg: the usual weights of a small, medium and
//   large one (edible part, rounded from USDA FoodData Central's portions),
//   or of one piece (a clove, a strawberry) — the table below.
// Grams stay possible everywhere. Shared by the API and the phone.

export type PortionLanguage = 'fr' | 'en' | 'es'
export type PortionKind = 'serving' | 'small' | 'medium' | 'large' | 'piece'

export interface FoodPortion {
  kind: PortionKind
  grams: number
  // The serving's own word (« barre ») or the piece's noun, in the language
  // asked; absent for the sizes (the app words them) and a serving without one.
  label?: string
  // French/Spanish gender of the food, to word the sizes (« petite pomme »).
  feminine?: boolean
}

// What a meal entry's unit can hold (MealEntry.unit, 20 characters).
export const PORTION_LABEL_MAX = 20

const round1 = (value: number) => Math.round(value * 10) / 10

// ---------------------------------------------------------------------------
// Open Food Facts' serving.

// « 2 barres (43 g) » / 43 → { label: 'barre', grams: 21.5 }. Undefined
// without a weight; no label when the serving names no unit (« 30 g »).
export function parseServing(
  size: string | undefined | null,
  quantity?: number | string | null,
): { label?: string; grams: number } | undefined {
  const text = (size ?? '').trim()
  const weight = /(\d+(?:[.,]\d+)?)\s*(g|gr|grammes?|ml)\b/i
  let grams = Number(quantity)
  if (!Number.isFinite(grams) || grams <= 0) {
    const found = weight.exec(text)
    grams = found ? Number(found[1]!.replace(',', '.')) : 0
  }
  if (!(grams > 0) || grams > 2_000) return undefined

  // The unit's words: the weight and what's in brackets taken out.
  const words = text
    .replace(/\([^)]*\)/g, ' ')
    .replace(new RegExp(weight.source, 'gi'), ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const head = /^(\d+(?:[.,]\d+)?)?\s*(.*)$/.exec(words)!
  const count = head[1] ? Number(head[1].replace(',', '.')) : 1
  let label = (head[2] ?? '')
    .replace(/[=:\-–,;/]+\s*$/, '')
    .replace(/\s+(de|d'|of|du|des)$/i, '')
    .trim()
    .toLowerCase()
  if (count > 1 && count <= 50) {
    grams /= count
    // « barres » → « barre »: one of them.
    if (label.length > 3) label = label.replace(/(?<=[a-zà-ÿ])[sx]$/u, '')
  }
  const useful = label.length > 0 && !/\d/.test(label) && !/^(g|gr|ml|portion|serving)$/.test(label)
  return {
    grams: round1(grams),
    ...(useful ? { label: label.slice(0, PORTION_LABEL_MAX).trim() } : {}),
  }
}

// ---------------------------------------------------------------------------
// The usual sizes of generic foods.

interface Sized {
  keys: string[]
  sizes: [small: number, medium: number, large: number]
  feminine?: boolean
  not?: RegExp
}
interface Piece {
  keys: string[]
  piece: number
  noun: Record<PortionLanguage, string>
  feminine?: boolean
  // Always sold dried (a date): the « dried » forms aren't left out.
  dried?: boolean
}

// Keys: the start of the name, before its first comma, without accents —
// French (CIQUAL), English (its English names) and Spanish. The longest key
// that starts the name wins (« pomme de terre » before « pomme »).
const SIZED: Sized[] = [
  { keys: ['oignon', 'onion', 'cebolla'], sizes: [70, 110, 150] },
  { keys: ['pomme de terre', 'potato', 'patata'], sizes: [100, 170, 280], feminine: true },
  { keys: ['patate douce', 'sweet potato', 'batata', 'boniato'], sizes: [110, 150, 200], feminine: true },
  { keys: ['pomme', 'apple', 'manzana'], sizes: [130, 180, 220], feminine: true },
  { keys: ['poire', 'pear', 'pera'], sizes: [140, 180, 230], feminine: true },
  { keys: ['banane', 'banana', 'platano'], sizes: [90, 120, 150], feminine: true },
  { keys: ['orange', 'naranja'], sizes: [100, 140, 185], feminine: true },
  {
    keys: ['clementine', 'mandarine', 'mandarin', 'clementina', 'mandarina'],
    sizes: [50, 70, 90],
    feminine: true,
  },
  { keys: ['kiwi'], sizes: [60, 75, 90] },
  { keys: ['peche', 'peach', 'melocoton'], sizes: [110, 150, 180], feminine: true },
  { keys: ['nectarine', 'nectarina'], sizes: [110, 150, 180], feminine: true },
  { keys: ['tomate', 'tomato'], sizes: [90, 125, 180], feminine: true },
  { keys: ['carotte', 'carrot', 'zanahoria'], sizes: [50, 70, 90], feminine: true },
  { keys: ['courgette', 'zucchini', 'calabacin'], sizes: [150, 200, 320], feminine: true },
  { keys: ['aubergine', 'eggplant', 'berenjena'], sizes: [250, 350, 450], feminine: true },
  { keys: ['poivron', 'sweet pepper', 'pimiento'], sizes: [120, 160, 200] },
  { keys: ['concombre', 'cucumber', 'pepino'], sizes: [200, 300, 400] },
  { keys: ['avocat', 'avocado', 'aguacate'], sizes: [110, 150, 200] },
  { keys: ['poireau', 'leek', 'puerro'], sizes: [90, 150, 200] },
  { keys: ['mangue', 'mango'], sizes: [200, 300, 400], feminine: true },
  { keys: ['citron vert', 'lime'], sizes: [45, 65, 80] },
  { keys: ['citron', 'lemon', 'limon'], sizes: [60, 85, 110] },
  { keys: ['pamplemousse', 'grapefruit', 'pomelo'], sizes: [230, 280, 330] },
  // An egg without its shell (S, M, L).
  { keys: ['oeuf', 'egg', 'huevo'], sizes: [45, 52, 60], not: /blanc|jaune|white|yolk|clara|yema|poudre|powder|polvo/ },
]

const PIECES: Piece[] = [
  { keys: ['ail', 'garlic', 'ajo'], piece: 5, noun: { fr: 'gousse', en: 'clove', es: 'diente' }, feminine: true },
  { keys: ['echalote', 'shallot', 'chalota'], piece: 30, noun: { fr: 'échalote', en: 'shallot', es: 'chalota' } },
  { keys: ['tomate cerise', 'cherry tomato', 'tomate cherry'], piece: 15, noun: { fr: 'tomate', en: 'tomato', es: 'tomate' } },
  { keys: ['fraise', 'strawberry', 'strawberries', 'fresa'], piece: 12, noun: { fr: 'fraise', en: 'strawberry', es: 'fresa' } },
  { keys: ['cerise', 'cherry', 'cereza'], piece: 8, noun: { fr: 'cerise', en: 'cherry', es: 'cereza' } },
  { keys: ['abricot', 'apricot', 'albaricoque'], piece: 40, noun: { fr: 'abricot', en: 'apricot', es: 'albaricoque' } },
  { keys: ['prune', 'plum', 'ciruela'], piece: 50, noun: { fr: 'prune', en: 'plum', es: 'ciruela' } },
  { keys: ['figue', 'fig', 'higo'], piece: 50, noun: { fr: 'figue', en: 'fig', es: 'higo' } },
  {
    keys: ['datte', 'date', 'datil'],
    piece: 8,
    noun: { fr: 'datte', en: 'date', es: 'dátil' },
    dried: true,
  },
  {
    keys: ['champignon', 'mushroom', 'champinon', 'seta'],
    piece: 18,
    noun: { fr: 'champignon', en: 'mushroom', es: 'champiñón' },
  },
]

// Not a whole fruit or vegetable any more (dried, canned, in a dish): no
// sizes for these.
const PROCESSED = new RegExp(
  '\\b(' +
    [
      'sec|secs|seche|seches|sechee?s?|poudre|puree|jus|appertisee?s?|concentre|confiture|compote|deshydratee?s?',
      'sirop|confit|chips|nectar|frites?|tarte|gateau|chausson|beignet|soupe|veloute|salade|sauce|pain',
      'crumble|clafoutis|gratin|mousse|yaourt|omelette|farcie?s?|tortilla',
      'dried|powder|juice|canned|paste|jam|syrup|fries|pie|cake|fritter|soup|salad|bread|muffin|yogurt',
      'omelet|stuffed|seco|polvo|zumo|conserva|mermelada|tarta|sopa|ensalada|pan',
    ].join('|') +
    ')\\b',
)

const fold = (text: string) =>
  text
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')

const gender = (feminine: boolean | undefined) => (feminine ? { feminine: true } : {})

function startsWithKey(head: string, key: string): boolean {
  return head === key || head.startsWith(`${key} `)
}

function genericPortions(name: string, language: PortionLanguage): FoodPortion[] {
  const folded = fold(name)
  const head = folded.split(',')[0]!.trim()
  type Hit = { key: string; entry: Sized | Piece }
  let best: Hit | undefined
  for (const entry of [...SIZED, ...PIECES]) {
    for (const key of entry.keys) {
      if (startsWithKey(head, key) && (!best || key.length > best.key.length)) best = { key, entry }
    }
  }
  if (!best) return []
  const { entry } = best
  if ('piece' in entry) {
    if (!entry.dried && PROCESSED.test(folded)) return []
    return [{ kind: 'piece', grams: entry.piece, label: entry.noun[language], ...gender(entry.feminine) }]
  }
  if (PROCESSED.test(folded) || entry.not?.test(folded)) return []
  const [small, medium, large] = entry.sizes
  return [
    { kind: 'small', grams: small, ...gender(entry.feminine) },
    { kind: 'medium', grams: medium, ...gender(entry.feminine) },
    { kind: 'large', grams: large, ...gender(entry.feminine) },
  ]
}

// A food's portions, best first: its serving when it has one, else the sizes
// or the piece of a generic food. Empty: grams only.
export function foodPortions(
  food: { name: string; servingGrams?: number | null; servingLabel?: string | null },
  language: PortionLanguage = 'fr',
): FoodPortion[] {
  if (food.servingGrams && food.servingGrams > 0) {
    return [{ kind: 'serving', grams: food.servingGrams, ...(food.servingLabel ? { label: food.servingLabel } : {}) }]
  }
  return genericPortions(food.name, language)
}

// The portion added by one tap: the serving, the medium one, the piece.
export function defaultPortion(portions: FoodPortion[]): FoodPortion | undefined {
  return portions.find((portion) => portion.kind === 'medium') ?? portions[0]
}
