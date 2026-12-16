// Epic 31 (Story 31.5) — the adventure: a map of regions and a weekly chapter.
// Pure: the phone derives everything from its own ledger, nothing here needs the
// PC. Every number is a STARTING VALUE, tuned by playing.
//
// Health first: a region never asks for volume, weight or calories (only a level,
// a streak length or a battle won), and a chapter never praises weight loss,
// eating less or training through fatigue; a week of Repos reads as a camp.
// Reaching a region or writing a chapter grants no XP.

import { levelOf } from './xp-rules'
import { addDay, daySpan, effectiveRestDays, mondayOf, streakState, STREAK_DAY_MIN_XP, type StreakInput } from './xp-streak'

// ---------------------------------------------------------------- the map

export interface RegionAsk {
  // The global level to reach.
  level: number
  // Days in a row, reached at least once (a streak that broke later keeps the region).
  streak?: number
  // Battles won so far.
  battles?: number
}

export interface Region {
  id: string
  // French fallback: the app shows them through its own tables (fr / en / es).
  name: string
  description: string
  asks: RegionAsk
}

// In the order they open. A region is reached only when the one before it is.
export const REGIONS: readonly Region[] = [
  { id: 'seuil', name: 'Le Seuil', description: 'Le début du chemin : une porte basse, un premier pas.', asks: { level: 1 } },
  {
    id: 'plaine',
    name: 'La Plaine des Premiers Pas',
    description: 'Un terrain large et plat où l’on apprend son souffle.',
    asks: { level: 3 },
  },
  {
    id: 'lisiere',
    name: 'La Lisière',
    description: 'Les premiers arbres : la route se resserre, la régularité s’installe.',
    asks: { level: 5, streak: 7 },
  },
  {
    id: 'collines',
    name: 'Les Collines du Vent',
    description: 'On y voit plus loin. Le vent porte ce qu’on a semé.',
    asks: { level: 8 },
  },
  {
    id: 'gue',
    name: 'Le Gué des Deux Rives',
    description: 'Une rivière à traverser, et un premier duel à avoir gagné.',
    asks: { level: 12, battles: 1 },
  },
  {
    id: 'plateaux',
    name: 'Les Hauts Plateaux',
    description: 'L’air est rare, le pas est sûr : trois semaines tenues.',
    asks: { level: 16, streak: 21 },
  },
  {
    id: 'citadelle',
    name: 'La Citadelle de Pierre',
    description: 'Des murs bâtis jour après jour, gardés par deux duels gagnés.',
    asks: { level: 20, battles: 2 },
  },
  {
    id: 'sommet',
    name: 'Le Sommet Calme',
    description: 'Là-haut, rien à prouver : un mois de présence suffit.',
    asks: { level: 25, streak: 30 },
  },
]

export const regionById = (id: string): Region | null => REGIONS.find((region) => region.id === id) ?? null

export interface AdventureProgress {
  level: number
  // The longest run of days so far (never goes down).
  bestStreak: number
  battlesWon: number
}

export function asksMet(asks: RegionAsk, progress: AdventureProgress): boolean {
  return (
    progress.level >= asks.level &&
    progress.bestStreak >= (asks.streak ?? 0) &&
    progress.battlesWon >= (asks.battles ?? 0)
  )
}

// What is still missing for a region; absent keys are met.
export interface RegionMissing {
  level?: number
  streak?: number
  battles?: number
}

export function regionMissing(asks: RegionAsk, progress: AdventureProgress): RegionMissing {
  const missing: RegionMissing = {}
  if (progress.level < asks.level) missing.level = asks.level - progress.level
  if (asks.streak && progress.bestStreak < asks.streak) missing.streak = asks.streak - progress.bestStreak
  if (asks.battles && progress.battlesWon < asks.battles) missing.battles = asks.battles - progress.battlesWon
  return missing
}

export interface MapState {
  // In order, the regions reached (the first one always is).
  reached: Region[]
  current: Region
  // The region to reach next, null at the end of the map.
  next: Region | null
  missing: RegionMissing | null
  // The ones after `next`, still locked.
  locked: Region[]
}

export function mapState(progress: AdventureProgress): MapState {
  const reached: Region[] = []
  for (const region of REGIONS) {
    if (!asksMet(region.asks, progress)) break
    reached.push(region)
  }
  const first = REGIONS[0]!
  const current = reached[reached.length - 1] ?? first
  const next = REGIONS[reached.length] ?? null
  return {
    reached,
    current,
    next,
    missing: next ? regionMissing(next.asks, progress) : null,
    locked: REGIONS.slice(reached.length + 1),
  }
}

// ---------------------------------------------------------------- history

export interface LedgerRow {
  day: string
  amount: number
  source: string
  // Marks (Repos, Renaissance) carry no XP; they are ignored here.
  sourceId?: string
}

// The first day each global level was reached, walking the ledger by day.
// Level 1 is the first day anything was earned.
export function levelFirstDays(rows: ReadonlyArray<Pick<LedgerRow, 'day' | 'amount'>>): Map<number, string> {
  const days = new Map<number, string>()
  const ordered = [...rows].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
  let xp = 0
  for (const row of ordered) {
    xp += row.amount
    const level = levelOf(xp).level
    if (!days.has(1)) days.set(1, row.day)
    for (let reached = 2; reached <= level; reached += 1) {
      if (!days.has(reached)) days.set(reached, row.day)
    }
  }
  return days
}

export interface StreakWalk {
  // The longest run up to `today`.
  best: number
  // The first day each asked length was reached.
  reachedOn: Map<number, string>
}

// Walks the days like `streakState` does (same rules for a day that counts, a
// Repos day, a planned rest day, a day a Renaissance took back) and records the
// longest run and the day each asked length was first reached.
export function streakWalk(input: StreakInput, thresholds: readonly number[]): StreakWalk {
  const { dayXp, today } = input
  const rests = effectiveRestDays(input.restDays ?? [])
  const bridged = new Set<string>()
  for (const rebirth of input.rebirths ?? []) {
    for (let day = rebirth.breakDay; day < rebirth.day; day = addDay(day, 1)) bridged.add(day)
  }
  const planned = input.plannedRest ?? new Set<string>()
  const days = [...dayXp.keys(), ...rests].filter((day) => day <= today).sort()
  const first = days[0]
  const reachedOn = new Map<number, string>()
  let length = 0
  let best = 0
  if (first) {
    for (let day = first; day <= today; day = addDay(day, 1)) {
      if ((dayXp.get(day) ?? 0) >= STREAK_DAY_MIN_XP) {
        length += 1
        if (length > best) best = length
        for (const wanted of thresholds) if (length >= wanted && !reachedOn.has(wanted)) reachedOn.set(wanted, day)
        continue
      }
      if (rests.has(day) || day === today || planned.has(day) || bridged.has(day)) continue
      length = 0
    }
  }
  return { best, reachedOn }
}

export interface AdventureInput {
  // The ledger's gains (all of them, every ring, the quest bonus included).
  gains: readonly LedgerRow[]
  streak: StreakInput
}

export interface Adventure {
  progress: AdventureProgress
  state: MapState
  // The day each reached region was first reached, in the order of the map.
  reachedDays: Array<{ regionId: string; day: string }>
}

// The adventure as it stood at the end of `until` (a day key): the level, the
// best streak and the battles won by then, and the day each region was reached.
// Derived, nothing stored: a region is "an event" because its day is found here.
export function adventureAsOf(input: AdventureInput, until: string, floor?: AdventureProgress): Adventure {
  const gains = input.gains.filter((gain) => gain.day <= until)
  const wonDays = [
    ...new Map(gains.filter((gain) => gain.source === 'battle_won').map((gain) => [gain.sourceId ?? gain.day, gain.day])).values(),
  ].sort()
  const wanted = [...new Set(REGIONS.map((region) => region.asks.streak).filter((n): n is number => !!n))]
  const walk = streakWalk({ ...input.streak, today: until }, wanted)
  const levelDays = levelFirstDays(gains)
  // The highest level ever walked to, like the best streak: never goes down.
  // `floor` is the high-water mark the phone kept (a deleted source does not
  // take a region back).
  const progress: AdventureProgress = {
    level: Math.max(1, floor?.level ?? 1, ...levelDays.keys()),
    bestStreak: Math.max(walk.best, floor?.bestStreak ?? 0),
    battlesWon: Math.max(wonDays.length, floor?.battlesWon ?? 0),
  }
  const state = mapState(progress)
  const reachedDays: Adventure['reachedDays'] = []
  // With no gain, no region is an event (Le Seuil is where the road starts).
  let previous = ''
  for (const region of gains.length === 0 ? [] : state.reached) {
    const parts = [levelDays.get(region.asks.level)]
    if (region.asks.streak) parts.push(walk.reachedOn.get(region.asks.streak))
    if (region.asks.battles) parts.push(wonDays[region.asks.battles - 1])
    // No known day (a source was deleted since): reached, but not announced again.
    if (parts.some((day) => day === undefined)) continue
    // A region is never reached before the one before it.
    const day = [...(parts as string[]), previous].sort().pop()!
    previous = day
    reachedDays.push({ regionId: region.id, day })
  }
  return { progress, state, reachedDays }
}

// The streak at the evening of `day`. When the day is over, an empty `day` has
// broken it (no grace of "today is not over"); while it is still the day, it keeps
// that grace.
export function streakAtEndOfDay(input: StreakInput, day: string, over: boolean): number {
  return over
    ? streakState({ ...input, today: addDay(day, 1) }).lengthBefore
    : streakState({ ...input, today: day }).current
}

// ---------------------------------------------------------------- the gains list

export type GainsItem<G extends { day: string }> =
  | { kind: 'gain'; gain: G }
  | { kind: 'region'; regionId: string; day: string }

// The gains list (newest first) with a line for each region reached, put before
// the first gain of that day or an older one. Only the regions reached on or
// after the oldest gain shown (the list is "recent"): older ones stay on the map.
// With no gain shown, every region reached is listed.
export function withRegionLines<G extends { day: string }>(
  gains: readonly G[],
  reachedDays: ReadonlyArray<{ regionId: string; day: string }>,
): Array<GainsItem<G>> {
  const oldest = gains.length ? gains[gains.length - 1]!.day : null
  const lines = reachedDays
    .filter((line) => oldest === null || line.day >= oldest)
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
  const out: Array<GainsItem<G>> = []
  let index = 0
  for (const gain of gains) {
    while (index < lines.length && lines[index]!.day >= gain.day) {
      out.push({ kind: 'region', regionId: lines[index]!.regionId, day: lines[index]!.day })
      index += 1
    }
    out.push({ kind: 'gain', gain })
  }
  while (index < lines.length) {
    out.push({ kind: 'region', regionId: lines[index]!.regionId, day: lines[index]!.day })
    index += 1
  }
  return out
}

// ---------------------------------------------------------------- the chapter

export const CHAPTER_ORIGINS = ['gemini', 'template'] as const
export type ChapterOrigin = (typeof CHAPTER_ORIGINS)[number]

export type ChapterQuest = 'none' | 'done' | 'partial' | 'missed'

// What the week really held: the ONLY thing the AI is told. Counts, never names,
// never weights, calories or anything personal.
export interface ChapterFacts {
  weekStart: string
  weekEnd: string
  sessions: number
  lessons: number
  battleSteps: number
  battlesWon: number
  questGoals: number
  questReached: number
  quest: ChapterQuest
  // The day streak at the end of the week.
  streak: number
  restDays: number
  // A week mostly of Repos: told as a camp.
  restWeek: boolean
  level: number
  regionId: string
  regionName: string
  // A region reached during this week, null when none.
  newRegionName: string | null
  // Story 31.7 — the worn items by name (fixed texts, never Mel's own words) and the
  // one put forward for the week, if any.
  gear: string[]
  intention: string | null
}

// A week with at least this many Repos days is told as a camp.
export const CHAPTER_REST_WEEK_DAYS = 4
// The text length the app accepts (a short passage, not an essay).
export const CHAPTER_MIN_CHARS = 40
export const CHAPTER_MAX_CHARS = 700
// From this hour on Sunday the week's chapter can be written (the week ends then).
export const CHAPTER_SUNDAY_HOUR = 18
// If Gemini cannot answer, wait this many days after the week ended for it,
// then write the template (the chapter is never rewritten once written).
export const CHAPTER_GRACE_DAYS = 2

export interface ChapterBasis {
  weekStart: string
  sessions: number
  lessons: number
  battleSteps: number
  battlesWon: number
  questGoals: number
  questReached: number
  streak: number
  restDays: number
  level: number
  regionId: string
  // The regions reached during the week, as ids (the last one is told).
  newRegionIds: readonly string[]
  gear?: readonly string[]
  intention?: string | null
}

const count = (value: number): number => (Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0)

export function chapterFacts(basis: ChapterBasis): ChapterFacts {
  const region = regionById(basis.regionId) ?? REGIONS[0]!
  const goals = count(basis.questGoals)
  const reached = Math.min(goals, count(basis.questReached))
  const restDays = Math.min(7, count(basis.restDays))
  const newRegion = basis.newRegionIds.length ? regionById(basis.newRegionIds[basis.newRegionIds.length - 1]!) : null
  return {
    weekStart: basis.weekStart,
    weekEnd: addDay(basis.weekStart, 6),
    sessions: count(basis.sessions),
    lessons: count(basis.lessons),
    battleSteps: count(basis.battleSteps),
    battlesWon: count(basis.battlesWon),
    questGoals: goals,
    questReached: reached,
    quest: goals === 0 ? 'none' : reached === goals ? 'done' : reached > 0 ? 'partial' : 'missed',
    streak: count(basis.streak),
    restDays,
    restWeek: restDays >= CHAPTER_REST_WEEK_DAYS,
    level: Math.max(1, count(basis.level)),
    regionId: region.id,
    regionName: region.name,
    newRegionName: newRegion ? newRegion.name : null,
    gear: [...(basis.gear ?? [])].slice(0, 5),
    intention: basis.intention ?? null,
  }
}

// Something happened: a week with nothing at all is not written.
export function chapterHasMaterial(facts: ChapterFacts): boolean {
  return (
    facts.sessions + facts.lessons + facts.battleSteps + facts.battlesWon + facts.questGoals + facts.restDays > 0 ||
    facts.newRegionName !== null
  )
}

// The most recent week whose chapter can be written, or null: a week is over
// from Sunday 18:00 on (local hour), and never earlier than that. Only the
// latest one is ever written (no backfill of old weeks).
export function chapterWeekDue(today: string, hour: number): string | null {
  const monday = mondayOf(today)
  const sunday = addDay(monday, 6)
  if (today === sunday && hour >= CHAPTER_SUNDAY_HOUR) return monday
  return addDay(monday, -7)
}

// The week to write now, or null: idempotent per week — a week that already has
// a chapter (even one deleted) is never written again.
export function chapterToWrite(today: string, hour: number, existingWeeks: Iterable<string>): string | null {
  const week = chapterWeekDue(today, hour)
  return week !== null && !new Set(existingWeeks).has(week) ? week : null
}

// What to do with an attempt to ask Gemini.
export type ChapterAttempt = 'answered' | 'invalid' | 'unavailable'
export type ChapterDecision = 'gemini' | 'template' | 'wait'

// answered -> the text goes through validateChapter (the caller turns an invalid
// answer into 'invalid'); invalid -> the template now (retrying would not fix
// a made-up number); unavailable -> wait for Gemini during the grace period,
// then the template.
export function chapterDecision(attempt: ChapterAttempt, today: string, weekStart: string): ChapterDecision {
  if (attempt === 'answered') return 'gemini'
  if (attempt === 'invalid') return 'template'
  return daySpan(addDay(weekStart, 6), today) > CHAPTER_GRACE_DAYS ? 'template' : 'wait'
}

// ---------------------------------------------------------------- the prompt

export const CHAPTER_INSTRUCTION = `Tu écris le chapitre hebdomadaire d'une aventure sobre, de fantasy discrète, en français.
Tu reçois des FAITS sur la semaine d'une personne. Tu écris 3 à 5 phrases au maximum (moins de ${CHAPTER_MAX_CHARS} caractères), à la troisième personne, sur « le voyageur ».
Règles strictes :
- N'utilise QUE les faits donnés. N'invente rien : aucun nombre, aucune date, aucun lieu autre que la région nommée, aucun personnage, aucun objet, aucun événement qui n'est pas dans les faits.
- Chaque nombre que tu écris doit figurer tel quel dans les faits. Dans le doute, n'écris pas de nombre.
- Les objets portés par le voyageur, s'il y en a, peuvent être nommés tels quels, sans rien leur ajouter.
- Une valeur à zéro n'est pas un échec : ne la reproche jamais, ne la mentionne que si c'est utile.
- Ne félicite jamais une perte de poids, le fait de manger moins, ni le fait de s'entraîner malgré la fatigue. Ne parle ni de poids, ni de calories, ni de régime.
- Une semaine de repos se raconte comme un campement, un repos mérité, jamais comme un retard.
- Ton calme, un peu joueur, sans emphase ni exclamation.`

export const CHAPTER_SCHEMA = {
  type: 'OBJECT',
  properties: { text: { type: 'STRING' } },
  required: ['text'],
}

const questWord: Record<ChapterQuest, string> = {
  none: 'aucune quête cette semaine',
  done: 'quête de la semaine accomplie',
  partial: 'quête de la semaine en partie accomplie',
  missed: 'quête de la semaine non accomplie (sans conséquence)',
}

// The facts as the lines the AI reads (and nothing else).
export function chapterFactLines(facts: ChapterFacts): string[] {
  const lines = [
    `Région où se trouve le voyageur : ${facts.regionName}`,
    `Niveau du voyageur : ${facts.level}`,
    `Séances faites : ${facts.sessions}`,
    `Leçons lues : ${facts.lessons}`,
    `Étapes de duel franchies : ${facts.battleSteps}`,
    `Duels gagnés : ${facts.battlesWon}`,
    `Quête : ${questWord[facts.quest]}${facts.questGoals ? ` (${facts.questReached} but${facts.questReached > 1 ? 's' : ''} sur ${facts.questGoals})` : ''}`,
    `Série de jours actifs en fin de semaine : ${facts.streak}`,
    `Jours de repos : ${facts.restDays}`,
  ]
  if (facts.restWeek) lines.push('Semaine de repos : à raconter comme un campement')
  if (facts.newRegionName) lines.push(`Nouvelle région atteinte cette semaine : ${facts.newRegionName}`)
  const gear = facts.gear ?? []
  if (gear.length > 0) lines.push(`Objets portés par le voyageur : ${gear.join(', ')}`)
  if (facts.intention) lines.push(`Objet mis en avant pour la semaine : ${facts.intention}`)
  return lines
}

// The prompt carries the week's facts only; the system instruction forbids
// inventing. Nothing about the person (no name, no e-mail, no body data).
export function chapterPrompt(facts: ChapterFacts): { system: string; prompt: string } {
  return {
    system: CHAPTER_INSTRUCTION,
    prompt: `Semaine du ${facts.weekStart} au ${facts.weekEnd}.
Faits (la seule matière du chapitre) :
${chapterFactLines(facts)
  .map((line) => `- ${line}`)
  .join('\n')}

Écris le chapitre : un champ « text ».`,
  }
}

// ---------------------------------------------------------------- validation

const NUMBER_WORDS: Record<string, number> = {
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  dix: 10,
  onze: 11,
  douze: 12,
  treize: 13,
  quatorze: 14,
  quinze: 15,
  seize: 16,
  vingt: 20,
  trente: 30,
  quarante: 40,
  cinquante: 50,
  soixante: 60,
  cent: 100,
}

// "un"/"une" are articles; every other number a text says, in digits or in the
// French words above, must be one the facts give.
export function factNumbers(facts: ChapterFacts): Set<number> {
  const numbers = new Set<number>([
    facts.sessions,
    facts.lessons,
    facts.battleSteps,
    facts.battlesWon,
    facts.questGoals,
    facts.questReached,
    facts.streak,
    facts.restDays,
    facts.level,
  ])
  // An item's name may hold a number ("Grimoire des 25 leçons"): it is a fact too.
  for (const name of [...(facts.gear ?? []), ...(facts.intention ? [facts.intention] : [])])
    for (const n of numbersIn(name)) numbers.add(n)
  return numbers
}

const UNIT_WORDS: Record<string, number> = { un: 1, une: 1 }
const compoundValue = (parts: readonly string[]): number | null => {
  let total = 0
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index]!
    if (part === 'et') continue
    const value = NUMBER_WORDS[part] ?? UNIT_WORDS[part]
    if (value === undefined) return null
    // quatre-vingt(s): four twenties.
    if (part === 'quatre' && parts[index + 1]?.replace(/s$/, '') === 'vingt') {
      total += 80
      index += 1
      continue
    }
    total += value
  }
  return total
}

// "neuf" is left out on purpose: it is as often "new" as nine. A compound
// (dix-sept, vingt-et-un, quatre-vingt-dix) is ONE number, never its parts.
export function numbersIn(text: string): number[] {
  const found: number[] = []
  for (const match of text.matchAll(/\d+(?:[.,]\d+)?/g)) found.push(Number(match[0].replace(',', '.')))
  for (const token of text.toLowerCase().match(/[a-zéèêàâîôûç]+(?:-[a-zéèêàâîôûç]+)*/g) ?? []) {
    const parts = token.split('-')
    if (parts.length > 1) {
      const whole = compoundValue(parts)
      if (whole !== null) {
        found.push(whole)
        continue
      }
    }
    for (const part of parts) {
      const value = NUMBER_WORDS[part]
      if (value !== undefined) found.push(value)
    }
  }
  return found
}

// Words that say what the chapter must never say.
const FORBIDDEN = new RegExp(
  [
    '\\bpoids\\b',
    'maigr',
    'minc',
    'affin',
    '\\bkilos?\\b',
    '\\bkg\\b',
    'calori',
    'r[ée]gime',
    'manger moins',
    'mang[ée] moins',
    'moins manger',
    'priv(?:er|ation|é)',
    'saut\\w* (?:un |le |des |les )?repas',
    'affam',
    '\\bfaim\\b',
    'ventre creux',
    // fasting: "jeûne", "jeûner", "jeuner" — never "jeune" (young).
    'je[uû]n(?:er|é|ant)\\b',
    'jeûn',
    'fatigu',
    '[ée]puis',
    '[àa] bout\\b',
    'malgr[ée]',
  ].join('|'),
  'i',
)

// Things a text must not say because the facts never give them: a date, a month,
// a weekday, a percentage.
const INVENTED = /%|pour cent|\b(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/i

// A counter at 0: the text must not announce one of them ("une séance", "un
// premier duel", "zéro leçon") — allowing one word between ("une seule séance").
const COUNTER_NOUNS: Array<{ count: (facts: ChapterFacts) => number; noun: string }> = [
  { count: (facts) => facts.sessions, noun: 's[ée]ances?' },
  { count: (facts) => facts.lessons, noun: 'le[çc]ons?' },
  { count: (facts) => facts.battleSteps, noun: '[ée]tapes?' },
  { count: (facts) => facts.battlesWon, noun: 'duels?' },
  { count: (facts) => facts.restDays, noun: 'jours? de (?:repos|camp)' },
]

function announcesZeroCounter(text: string, facts: ChapterFacts): boolean {
  return COUNTER_NOUNS.some(
    ({ count, noun }) =>
      count(facts) === 0 &&
      new RegExp(`\\b(?:un|une|premi[eè]re?|z[ée]ro)\\s+(?:\\S+\\s+)?${noun}\\b`, 'i').test(text),
  )
}

// The region names are facts: their own words ("Deux Rives", "Premiers Pas") are
// not numbers or announcements.
function withoutNames(text: string, facts: ChapterFacts): string {
  let out = text
  for (const name of [facts.regionName, facts.newRegionName]) {
    if (name) out = out.split(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')).join(' ')
  }
  return out
}

export type ChapterCheck = { ok: true; text: string } | { ok: false; reason: 'empty' | 'short' | 'long' | 'number' | 'health' }

// Every number in the text appears in the facts; the length is a short passage;
// nothing about weight, calories or pushing through fatigue.
export function validateChapter(raw: unknown, facts: ChapterFacts): ChapterCheck {
  const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : ''
  if (!text) return { ok: false, reason: 'empty' }
  if (text.length < CHAPTER_MIN_CHARS) return { ok: false, reason: 'short' }
  if (text.length > CHAPTER_MAX_CHARS) return { ok: false, reason: 'long' }
  const allowed = factNumbers(facts)
  const body = withoutNames(text, facts)
  if (numbersIn(body).some((value) => !allowed.has(value))) return { ok: false, reason: 'number' }
  if (INVENTED.test(body) || announcesZeroCounter(body, facts)) return { ok: false, reason: 'number' }
  if (FORBIDDEN.test(text)) return { ok: false, reason: 'health' }
  return { ok: true, text }
}

// Gemini's answer `{ text }` to a validated text; anything else is invalid.
export function parseChapterAnswer(value: unknown, facts: ChapterFacts): ChapterCheck {
  const text = value && typeof value === 'object' ? (value as { text?: unknown }).text : null
  return validateChapter(text, facts)
}

// ---------------------------------------------------------------- the template

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

// Deterministic French fallback: same facts, same text. Uses only numbers the
// facts hold, so it always passes validateChapter.
export function chapterTemplate(facts: ChapterFacts): string {
  const variant = ((Math.floor(daySpan('2026-01-05', facts.weekStart) / 7) % 3) + 3) % 3
  const parts: string[] = []
  if (facts.restWeek) {
    parts.push(
      [
        `Cette semaine, le voyageur a dressé un camp à ${facts.regionName} : ${plural(facts.restDays, 'jour', 'jours')} de repos, et c’est aussi une façon d’avancer.`,
        `Le voyageur a posé son sac à ${facts.regionName} : ${plural(facts.restDays, 'jour', 'jours')} de camp, le feu bas, le souffle qui revient.`,
        `À ${facts.regionName}, le voyageur a campé ${plural(facts.restDays, 'jour', 'jours')} : un repos qui compte autant qu’une marche.`,
      ][variant]!,
    )
  } else {
    parts.push(
      [
        `Cette semaine, le voyageur a marché dans ${facts.regionName}.`,
        `Le voyageur a poursuivi sa route à ${facts.regionName}.`,
        `Une nouvelle semaine de route pour le voyageur, du côté de ${facts.regionName}.`,
      ][variant]!,
    )
  }
  const done: string[] = []
  if (facts.sessions > 0) done.push(plural(facts.sessions, 'séance', 'séances'))
  if (facts.lessons > 0) done.push(plural(facts.lessons, 'leçon lue', 'leçons lues'))
  if (facts.battleSteps > 0) done.push(plural(facts.battleSteps, 'étape de duel franchie', 'étapes de duel franchies'))
  if (done.length > 0) parts.push(`Dans son carnet : ${done.join(', ')}.`)
  else if (!facts.restWeek) parts.push('La route a été calme : rien n’est perdu, le chemin reste là.')
  if (facts.battlesWon > 0) parts.push(`${plural(facts.battlesWon, 'duel gagné', 'duels gagnés')} : un nom de plus sur la carte.`)
  if (facts.quest === 'done') parts.push('La quête de la semaine est accomplie.')
  else if (facts.quest === 'partial')
    parts.push(`La quête est à moitié faite : ${facts.questReached} but${facts.questReached > 1 ? 's' : ''} sur ${facts.questGoals}.`)
  else if (facts.quest === 'missed') parts.push('La quête n’a pas été menée à terme ; ce n’est pas grave, rien n’est perdu.')
  if (facts.streak > 1) parts.push(`La série tient : ${facts.streak} jours.`)
  if (facts.newRegionName) parts.push(`Une nouvelle contrée s’ouvre : ${facts.newRegionName}.`)
  const gear = facts.gear ?? []
  if (gear.length > 0) parts.push(`À son côté : ${gear.join(', ')}.`)
  if (facts.intention) parts.push(`Cette semaine, il a mis en avant : ${facts.intention}.`)
  parts.push(facts.restWeek ? `Niveau ${facts.level}. Le camp se lève quand le voyageur est prêt.` : `Niveau ${facts.level}. La route continue.`)
  return parts.join(' ')
}

// What is stored for a week: the text, where it came from, and the facts used.
export function chapterText(
  facts: ChapterFacts,
  answer: ChapterCheck | null,
): { text: string; origin: ChapterOrigin } {
  if (answer && answer.ok) return { text: answer.text, origin: 'gemini' }
  return { text: chapterTemplate(facts), origin: 'template' }
}
