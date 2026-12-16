// Epic 31 (Story 31.1) — the journey's rules. Pure and versioned: the phone's
// scanner (apps/mobile/src/offline/xp-repo.ts) and the tests read the same
// numbers. Every number below is a STARTING VALUE, tuned by playing (Mel,
// 2026-12-09): this file is the one place to change them. Events keep the
// `rulesVersion` they were earned under, so tuning never rewrites the past:
// bump XP_RULES_VERSION when the numbers change.

// Version 2 (Story 31.3): an amount can carry the streak's bonus. Events earned
// under version 1 keep their amount (they spend the day's cap first, untouched).
export const XP_RULES_VERSION = 3

// The five rings are the five skills (Epic 31, Foundations).
export const XP_RINGS = ['terre', 'eau', 'feu', 'vent', 'vide'] as const
export type XpRing = (typeof XP_RINGS)[number]

// How well an action is proven: ticked by hand, backed by something attached
// (a photo, a typed note), measured by a sensor.
export const XP_PROOFS = ['declared', 'backed', 'measured'] as const
export type XpProof = (typeof XP_PROOFS)[number]

// What earns XP. A warm-up or a stretch never appears here: it is part of its
// session. Health first (Epic 31, Foundations): nothing here depends on eating
// less, on the direction of the weight, or on training through fatigue; a
// weigh-in earns the same whatever the number.
export const XP_SOURCES = [
  'workout',
  'habit',
  'lesson',
  'quiz',
  'examen',
  'battle_step',
  'battle_won',
  // Story 31.2
  'meal',
  'weigh_in',
  'steps',
  'record',
  'note',
  'dream',
  'journal',
  'person',
  'source',
  'retreat',
] as const
export type XpSource = (typeof XP_SOURCES)[number]

export const XP_BASE: Record<XpSource, { ring: XpRing; base: number }> = {
  workout: { ring: 'terre', base: 40 },
  habit: { ring: 'terre', base: 8 },
  lesson: { ring: 'eau', base: 25 },
  quiz: { ring: 'eau', base: 40 },
  examen: { ring: 'vide', base: 20 },
  battle_step: { ring: 'feu', base: 30 },
  battle_won: { ring: 'feu', base: 200 },
  meal: { ring: 'terre', base: 5 },
  weigh_in: { ring: 'terre', base: 10 },
  // The day's steps goal reached.
  steps: { ring: 'terre', base: 15 },
  // A record (not a victory) in a session, one bonus per exercise, not per set.
  record: { ring: 'terre', base: 10 },
  note: { ring: 'vide', base: 5 },
  dream: { ring: 'vide', base: 10 },
  journal: { ring: 'vide', base: 12 },
  // Vent: a person met, a source (a book, a video, a school) met.
  person: { ring: 'vent', base: 15 },
  source: { ring: 'vent', base: 15 },
  retreat: { ring: 'vide', base: 150 },
}

// The proof tiers a source can reach: decided by the source, not by Mel.
// declared: ticked or typed by hand · backed: a photo is attached ·
// measured: the sensors or a sync (the watch's session, the day's steps).
export const XP_PROOF_TIERS: Record<XpSource, readonly XpProof[]> = {
  workout: ['declared', 'measured'],
  habit: ['declared'],
  lesson: ['declared'],
  quiz: ['declared'],
  examen: ['declared'],
  battle_step: ['declared'],
  battle_won: ['declared'],
  meal: ['declared', 'backed'],
  weigh_in: ['declared', 'backed'],
  steps: ['measured'],
  record: ['declared'],
  note: ['declared'],
  dream: ['declared'],
  journal: ['declared'],
  person: ['declared'],
  source: ['declared'],
  retreat: ['declared'],
}

// Actions of one source that count at most `max` per group: a day, or a
// session (a record's group is its session). Over it, the action earns nothing.
export const XP_COUNT_LIMIT: Partial<Record<XpSource, { per: 'day' | 'session'; max: number }>> = {
  meal: { per: 'day', max: 3 },
  weigh_in: { per: 'day', max: 1 },
  note: { per: 'day', max: 3 },
  steps: { per: 'day', max: 1 },
  record: { per: 'session', max: 3 },
}

export const XP_PROOF_MULTIPLIER: Record<XpProof, number> = {
  declared: 1,
  backed: 1.5,
  measured: 2,
}

// A cap per ring and per day stops grinding.
export const XP_DAILY_CAP_PER_RING = 120

// A quiz counts as passed from this share of right answers.
export const QUIZ_PASS_RATIO = 0.6

export function quizPassed(right: number, total: number): boolean {
  return total > 0 && right / total >= QUIZ_PASS_RATIO
}

export function xpRingOf(source: XpSource): XpRing {
  return XP_BASE[source].ring
}

// The XP an action is worth before the day's cap. `bonusPct` is the streak's
// bonus (Story 31.3), applied to the base × proof amount, before the cap.
export function xpFor(source: XpSource, proof: XpProof, bonusPct = 0): number {
  return Math.round((XP_BASE[source].base * XP_PROOF_MULTIPLIER[proof] * (100 + bonusPct)) / 100)
}

export interface StoredXpEvent {
  source: string
  proof: XpProof
  amount: number
  rulesVersion: number
  bonusPct: number
}

// What an event already in the ledger is worth before the day's cap, and whether
// its amount is frozen. An event earned under another rules version (or from an
// unknown source: a mark) keeps its amount, untouched, unless a better proof
// raises it (then it is worked out again under the current rules, with no bonus).
// An event of the current version keeps the streak's bonus it was earned with.
export function eventRaw(event: StoredXpEvent, proof: XpProof = event.proof): { raw: number; fixed: boolean } {
  const known = event.source in XP_BASE
  // Version 3 changed only the level curve: a version-2 event keeps its streak bonus.
  const current = event.rulesVersion >= 2
  const raised = proof !== event.proof
  const fixed = !known || (!current && !raised)
  return {
    fixed,
    raw: fixed ? event.amount : xpFor(event.source as XpSource, proof, current ? event.bonusPct : 0),
  }
}

// The bonus a new event is frozen with: none for the Héritage.
export function bonusForNew(legacy: boolean, streakBonusPct: number): number {
  return legacy ? 0 : Math.max(0, Math.floor(streakBonusPct))
}

// The day's cap on one ring: `already` is what the ring earned that day so
// far; `amounts` are the new actions in order of creation. Each gets what is
// left under the cap, the part over it is not granted.
export function grantUnderCap(already: number, amounts: readonly number[], cap = XP_DAILY_CAP_PER_RING): number[] {
  let left = Math.max(0, cap - already)
  return amounts.map((amount) => {
    const granted = Math.max(0, Math.min(amount, left))
    left -= granted
    return granted
  })
}

export interface Countable {
  source: XpSource
  sourceId: string
  day: string
  at: number
  // The session an action belongs to (records).
  group?: string
}

// Keeps the actions that count under XP_COUNT_LIMIT: per source and group (the
// day, or the session), the first ones in order of the action (the id breaks a
// tie, so the result never depends on the order they are given in).
export function limitCounts<T extends Countable>(items: readonly T[]): T[] {
  const sorted = [...items].sort(
    (a, b) => a.at - b.at || (a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : 0),
  )
  const used = new Map<string, number>()
  return sorted.filter((item) => {
    const limit = XP_COUNT_LIMIT[item.source]
    if (!limit) return true
    const key = `${item.source}\u0000${limit.per === 'day' ? item.day : (item.group ?? item.day)}`
    const count = used.get(key) ?? 0
    if (count >= limit.max) return false
    used.set(key, count + 1)
    return true
  })
}

// Whether a step count reaches the goal (a goal of 0 or less never counts).
export function stepsGoalReached(steps: number | null, goal: number): boolean {
  return steps !== null && goal > 0 && steps >= goal
}

// The proof of a weigh-in or a meal: backed by a photo, else declared. The
// number on the scale (or the calories) never changes it.
export function photoProof(hasPhoto: boolean): XpProof {
  return hasPhoto ? 'backed' : 'declared'
}

// Which kind of scan this is, from what the phone remembers: the first one over
// an empty ledger is the backfill; a phone that scanned before the scan gained
// sources (`storedVersion` older than `currentVersion`) reads all its history
// once more; every other scan reads only the recent days.
export function scanKind(
  scannedDay: string | null,
  hasEvents: boolean,
  storedVersion: string | null,
  currentVersion: string,
): 'backfill' | 'rescan' | 'recent' {
  if (scannedDay === null) return hasEvents ? 'recent' : 'backfill'
  return storedVersion !== currentVersion ? 'rescan' : 'recent'
}

// What a backfill or a rescan finds from before today is "Héritage".
export function isLegacyGain(kind: 'backfill' | 'rescan' | 'recent', day: string, today: string): boolean {
  return kind !== 'recent' && day < today
}

// The key of a Vent source: its name, trimmed and lowercased; a long name is
// cut and ends with a short stable hash of the whole, so the key stays under
// the ledger's 100 characters (phone and API share this one rule).
export const XP_SOURCE_ID_MAX = 100
export function sourceKey(name: string): string {
  const normalized = name.trim().toLowerCase()
  if (normalized.length <= XP_SOURCE_ID_MAX) return normalized
  let hash = 5381
  for (let i = 0; i < normalized.length; i += 1) hash = ((hash * 33) ^ normalized.charCodeAt(i)) >>> 0
  return `${normalized.slice(0, XP_SOURCE_ID_MAX - 10)}~${hash.toString(36).padStart(8, '0')}`
}

// A rescan (history read again for new sources) never lowers a gain already
// seen: what is granted stays, new old actions share what is left under the cap.
export function keepsGranted(kind: 'backfill' | 'rescan' | 'recent'): boolean {
  return kind === 'rescan'
}

export interface CappedEvent {
  id: string
  // When the action happened (not when it was found): the cap follows it.
  at: number
  // What it is worth before the cap; for a `fixed` event, what it was granted.
  raw: number
  // Earned under older rules: its amount stays as it is and uses the cap first.
  fixed?: boolean
}

// One ring on one day, from scratch: the events in order of the action (the id
// breaks a tie, so the result never depends on the order they are given in) get
// what is left under the cap. Running it again on the same events gives the same
// amounts; removing an early event pays a later one that was cut.
export function capDay(events: readonly CappedEvent[], cap = XP_DAILY_CAP_PER_RING): Map<string, number> {
  const granted = new Map<string, number>()
  let already = 0
  for (const event of events) {
    if (event.fixed) {
      granted.set(event.id, event.raw)
      already += event.raw
    }
  }
  const open = events
    .filter((event) => !event.fixed)
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const amounts = grantUnderCap(
    already,
    open.map((event) => event.raw),
    cap,
  )
  open.forEach((event, index) => granted.set(event.id, amounts[index]!))
  return granted
}

// A day whose actions are not all timed (a source out of the scan's window):
// what is already granted stays, and the changed or new actions — in order of
// the action — only share what is left under the cap.
export function grantLate(
  already: number,
  events: ReadonlyArray<{ id: string; at: number; raw: number }>,
  cap = XP_DAILY_CAP_PER_RING,
): Map<string, number> {
  const open = [...events].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const amounts = grantUnderCap(
    already,
    open.map((event) => event.raw),
    cap,
  )
  return new Map(open.map((event, index) => [event.id, amounts[index]!]))
}

// An action found again by the scanner: its event is alive (keep it), or was
// deleted and the deletion is still waiting to be sent for the same day (bring
// that event back, so the PC never sees a delete and a create of one action
// under two ids), or there is none (create it).
export function xpEntryPlan(
  entry: { deleted: boolean; day: string } | null,
  day: string,
): 'keep' | 'revive' | 'create' {
  if (!entry) return 'create'
  if (!entry.deleted) return 'keep'
  return entry.day === day ? 'revive' : 'create'
}

// ---------------------------------------------------------------- levels

// Epic 33: passing level L costs 300 × L² + 100 × L XP (1→2 400, 2→3 1 400, 3→4 3 000…);
// level 1 starts at 0 XP. About 100 XP a day: 4 days, 2 weeks, a month, 7 weeks…
export function levelCost(level: number): number {
  return 300 * level * level + 100 * level
}

// Story 33.1/33.2: Éclats = cycle XP ÷ 500 × (1 + 0.15 × (level − 3)), rounded down.
export const ECLATS_XP_PER = 500
export const ECLATS_LEVEL_BONUS = 0.15
export const ASCENSION_MIN_LEVEL = 3

export function eclatsFor(cycleXp: number, level: number): number {
  const factor = 1 + ECLATS_LEVEL_BONUS * Math.max(0, level - ASCENSION_MIN_LEVEL)
  return Math.max(0, Math.floor((Math.max(0, cycleXp) / ECLATS_XP_PER) * factor))
}

// The Héritage: the whole lifetime XP of the day the new curve arrived, turned once into Éclats
// at the rate of the level that XP reaches on the new curve.
export function heritageEclats(lifetimeXp: number): number {
  return eclatsFor(lifetimeXp, levelOf(lifetimeXp).level)
}

// The ledger's gains that count for the level of the game: those written after the last
// cycle mark (Héritage, later an Ascension). `startedAt` is that mark's creation time (ms),
// null when there is none yet.
export function cycleGains<T extends { createdAt: number }>(gains: readonly T[], startedAt: number | null): T[] {
  return startedAt === null ? [...gains] : gains.filter((gain) => gain.createdAt > startedAt)
}

export interface LevelProgress {
  level: number
  // XP gained inside the current level.
  into: number
  // XP the current level costs.
  needed: number
}

export function levelOf(xp: number): LevelProgress {
  let level = 1
  let left = Math.max(0, Math.floor(xp))
  while (left >= levelCost(level)) {
    left -= levelCost(level)
    level += 1
  }
  return { level, into: left, needed: levelCost(level) }
}

// ---------------------------------------------------------------- summary

export interface XpEventLike {
  ring: XpRing
  amount: number
}

export interface RingSummary extends LevelProgress {
  ring: XpRing
  xp: number
}

export interface XpSummary extends LevelProgress {
  xp: number
  rings: Record<XpRing, RingSummary>
  // The ring that leads, null when none does (a tie, or nothing yet).
  dominant: XpRing | null
  title: string
}

// A plain title per ring, for when it leads; a neutral one otherwise.
export const XP_TITLES: Record<XpRing, string> = {
  terre: 'Gardien de la Terre',
  eau: "Veilleur de l'Eau",
  feu: 'Forgeron du Feu',
  vent: 'Moine du Vent',
  vide: 'Ermite du Vide',
}
export const XP_NEUTRAL_TITLE = 'Voyageur'
// Under this total, no title yet.
export const XP_TITLE_FROM = 100

export function xpTitle(rings: Record<XpRing, number>, total: number): { dominant: XpRing | null; title: string } {
  const ranked = [...XP_RINGS].sort((a, b) => rings[b] - rings[a])
  const [first, second] = ranked
  if (total < XP_TITLE_FROM || !first || rings[first] <= 0 || (second && rings[second] === rings[first])) {
    return { dominant: null, title: XP_NEUTRAL_TITLE }
  }
  return { dominant: first, title: XP_TITLES[first] }
}

export function summarizeXp(events: readonly XpEventLike[]): XpSummary {
  const byRing: Record<XpRing, number> = { terre: 0, eau: 0, feu: 0, vent: 0, vide: 0 }
  for (const event of events) byRing[event.ring] += event.amount
  const xp = XP_RINGS.reduce((sum, ring) => sum + byRing[ring], 0)
  const rings = Object.fromEntries(
    XP_RINGS.map((ring) => [ring, { ring, xp: byRing[ring], ...levelOf(byRing[ring]) }]),
  ) as Record<XpRing, RingSummary>
  return { xp, ...levelOf(xp), rings, ...xpTitle(byRing, xp) }
}

// The events that raised the global level, oldest first in, id → the level
// reached. `ordered` must be in order of earning.
export function levelUps(ordered: ReadonlyArray<{ id: string; amount: number }>): Map<string, number> {
  const reached = new Map<string, number>()
  let xp = 0
  for (const event of ordered) {
    const before = levelOf(xp).level
    xp += event.amount
    const after = levelOf(xp).level
    if (after > before) reached.set(event.id, after)
  }
  return reached
}

// ---------------------------------------------------------------- listing

export interface XpRuleRow {
  source: XpSource
  ring: XpRing
  base: number
  // What each reachable proof tier earns, before the day's cap.
  tiers: Array<{ proof: XpProof; amount: number }>
  limit: { per: 'day' | 'session'; max: number } | null
}

// The rules as the "Comment gagner de l'XP" screen shows them, grouped by ring
// (in ring order, sources in the order of XP_SOURCES): generated from the same
// tables the scanner reads, so a number is never written twice.
export function xpRulesListing(): Array<{ ring: XpRing; rows: XpRuleRow[] }> {
  return XP_RINGS.map((ring) => ({
    ring,
    rows: XP_SOURCES.filter((source) => XP_BASE[source].ring === ring).map((source) => ({
      source,
      ring,
      base: XP_BASE[source].base,
      tiers: XP_PROOF_TIERS[source].map((proof) => ({ proof, amount: xpFor(source, proof) })),
      limit: XP_COUNT_LIMIT[source] ?? null,
    })),
  })).filter((group) => group.rows.length > 0)
}
