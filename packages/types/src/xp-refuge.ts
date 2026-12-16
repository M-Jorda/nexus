// Epic 31 (Story 31.6) — the refuge and the relics.
// Pure and derived: the phone reads its own ledger, nothing here needs the PC and
// nothing is stored except a high-water mark of the relics (kept on the phone, not
// synced, only ever added to), so that deleting a source never takes one back.
//
// Health first: no building or relic asks for volume, weight or calories; only
// levels, streak lengths, battles won and counts of things done (a session, a
// lesson). Earning a relic or raising a building grants no XP.
// Every number is a STARTING VALUE, tuned by playing.

import { levelFirstDays, streakWalk, type LedgerRow } from './xp-adventure'
import { levelOf, XP_RINGS, type XpRing } from './xp-rules'
import type { StreakInput } from './xp-streak'

// ---------------------------------------------------------------- the buildings

export interface BuildingStage {
  // The ring level from which this stage stands.
  from: number
  name: string
  // What it changed, one line.
  line: string
}

export interface Building {
  id: string
  ring: XpRing
  name: string
  description: string
  stages: readonly BuildingStage[]
}

// One building per ring. Its level IS the ring's level; its stage (a name and a
// line) changes at a few levels. French text is the fallback, the screen may read
// its own translation through `L()`.
export const BUILDINGS: readonly Building[] = [
  {
    id: 'forge',
    ring: 'terre',
    name: 'La forge',
    description: 'Là où le corps se travaille : séances, repas, pas, habitudes.',
    stages: [
      { from: 1, name: 'Un foyer et une enclume', line: 'Le feu est allumé, il reste tout à forger.' },
      { from: 4, name: 'Un atelier', line: 'Un toit, des outils rangés, un geste qui devient habitude.' },
      { from: 8, name: 'Une forge de village', line: 'On vient de loin pour ce qui en sort.' },
      { from: 14, name: 'La grande forge', line: 'Le marteau bat tout seul, au rythme de tes semaines.' },
    ],
  },
  {
    id: 'bibliotheque',
    ring: 'eau',
    name: 'La bibliothèque',
    description: 'Là où l’on apprend : leçons, quiz, cartes, espagnol.',
    stages: [
      { from: 1, name: 'Une étagère', line: 'Quelques livres, une chandelle.' },
      { from: 4, name: 'Un cabinet de lecture', line: 'Une table, une lampe, des notes qui s’empilent.' },
      { from: 8, name: 'Une salle voûtée', line: 'Les rayons montent jusqu’au plafond.' },
      { from: 14, name: 'La grande bibliothèque', line: 'Ce qui s’y trouve se retrouve toujours.' },
    ],
  },
  {
    id: 'foyer',
    ring: 'feu',
    name: 'Le foyer',
    description: 'Là où l’on se bat pour un but daté : ses étapes et sa victoire.',
    stages: [
      { from: 1, name: 'Un feu de camp', line: 'Une braise qu’on entretient.' },
      { from: 4, name: 'Une cheminée', line: 'Le feu tient la nuit.' },
      { from: 8, name: 'Un grand âtre', line: 'On s’y réchauffe avant chaque duel.' },
      { from: 14, name: 'Le brasier', line: 'Un feu qu’on voit de loin, et qui montre le chemin.' },
    ],
  },
  {
    id: 'tour',
    ring: 'vent',
    name: 'La tour de guet',
    description: 'Là où l’on regarde ailleurs : personnes et sources rencontrées.',
    stages: [
      { from: 1, name: 'Un perchoir', line: 'On y voit déjà l’horizon.' },
      { from: 4, name: 'Un poste de guet', line: 'Des échelles, une longue-vue.' },
      { from: 8, name: 'Une tour de pierre', line: 'Les messages arrivent de plusieurs routes.' },
      { from: 14, name: 'La haute tour', line: 'Le vent y porte les nouvelles de partout.' },
    ],
  },
  {
    id: 'salle',
    ring: 'vide',
    name: 'La salle calme',
    description: 'Là où l’on prend du recul : bilan du soir, journal, rêves, notes, retraite.',
    stages: [
      { from: 1, name: 'Un coin tranquille', line: 'Un coussin, un peu de silence.' },
      { from: 4, name: 'Une cellule', line: 'Un carnet ouvert, la porte fermée.' },
      { from: 8, name: 'Un cloître', line: 'On y marche lentement, et on y pense mieux.' },
      { from: 14, name: 'La salle calme', line: 'Rien n’y presse, tout s’y range.' },
    ],
  },
]

export interface BuildingState {
  building: Building
  // The ring's level.
  level: number
  stage: BuildingStage
  // The next stage and the level it asks, null at the last one.
  next: BuildingStage | null
}

export function buildingStage(building: Building, level: number): { stage: BuildingStage; next: BuildingStage | null } {
  const lv = Math.max(1, Math.floor(level))
  let index = 0
  building.stages.forEach((stage, i) => {
    if (stage.from <= lv) index = i
  })
  return { stage: building.stages[index]!, next: building.stages[index + 1] ?? null }
}

// The highest ring levels ever seen on this phone: a building never goes back, even
// when a deleted source lowers the ring's XP. Returns the levels to show and the
// mark to keep (null when nothing is higher).
export function raiseLevelMark(
  mark: Partial<Record<XpRing, number>>,
  levels: Record<XpRing, number>,
): { shown: Record<XpRing, number>; keep: Record<XpRing, number> | null } {
  const shown = {} as Record<XpRing, number>
  let changed = false
  for (const ring of XP_RINGS) {
    shown[ring] = Math.max(1, mark[ring] ?? 1, levels[ring] ?? 1)
    if (shown[ring] > (mark[ring] ?? 0)) changed = true
  }
  return { shown, keep: changed ? shown : null }
}

export function refugeState(ringLevels: Record<XpRing, number>): BuildingState[] {
  return BUILDINGS.map((building) => {
    const level = Math.max(1, ringLevels[building.ring] ?? 1)
    return { building, level, ...buildingStage(building, level) }
  })
}

// ---------------------------------------------------------------- the relics

export interface RelicDef {
  id: string
  name: string
  line: string
}

export interface RelicRow extends LedgerRow {
  ring: XpRing
}

const GLOBAL_LEVELS = [5, 10, 15, 20, 25] as const
const RING_LEVEL = 5
const STREAKS = [7, 30, 100] as const
const BATTLES = [1, 3] as const
const SESSIONS = [10, 50, 100] as const
const LESSONS = [25, 100] as const

const RING_NAME: Record<XpRing, string> = {
  terre: 'la Terre',
  eau: 'l’Eau',
  feu: 'le Feu',
  vent: 'le Vent',
  vide: 'le Vide',
}

const plural = (n: number, one: string, many: string): string => (n === 1 ? `${n} ${one}` : `${n} ${many}`)

// Every relic there can be, in the order they are shown.
export const RELICS: readonly RelicDef[] = [
  { id: 'first_step', name: 'Le premier pas', line: 'La première chose faite, et l’aventure commence.' },
  ...GLOBAL_LEVELS.map((n) => ({
    id: `level_${n}`,
    name: `Niveau ${n}`,
    line: `Le voyageur a atteint le niveau ${n}.`,
  })),
  ...XP_RINGS.map((ring) => ({
    id: `ring_${ring}_${RING_LEVEL}`,
    name: `${RING_NAME[ring][0]!.toUpperCase()}${RING_NAME[ring].slice(1)}, niveau ${RING_LEVEL}`,
    line: `Un souffle installé du côté de ${RING_NAME[ring]}.`,
  })),
  ...STREAKS.map((n) => ({
    id: `streak_${n}`,
    name: `${n} jours de suite`,
    line: `Une série de ${n} jours, tenue.`,
  })),
  ...BATTLES.map((n) => ({
    id: `battles_${n}`,
    name: n === 1 ? 'Le premier duel gagné' : `${plural(n, 'duel gagné', 'duels gagnés')}`,
    line: n === 1 ? 'Un but daté, atteint.' : `${n} buts datés, atteints.`,
  })),
  ...SESSIONS.map((n) => ({
    id: `sessions_${n}`,
    name: `${plural(n, 'séance', 'séances')}`,
    line: `${n} séances faites, chacune à son rythme.`,
  })),
  ...LESSONS.map((n) => ({
    id: `lessons_${n}`,
    name: `${plural(n, 'leçon', 'leçons')}`,
    line: `${n} leçons suivies jusqu’au bout.`,
  })),
]

export const relicById = (id: string): RelicDef | null => RELICS.find((relic) => relic.id === id) ?? null

export interface Relic extends RelicDef {
  // The day it was first earned.
  day: string
}

export interface RelicInput {
  gains: readonly RelicRow[]
  streak: StreakInput
}

// The day the nth distinct thing of a source was first done.
export function nthDay(rows: readonly RelicRow[], source: string, n: number): string | undefined {
  const firstDay = new Map<string, string>()
  for (const row of rows) {
    // A row capped to 0 XP is still a thing done: count what was done, not what was paid.
    if (row.source !== source) continue
    const key = row.sourceId ?? row.day
    const seen = firstDay.get(key)
    if (seen === undefined || row.day < seen) firstDay.set(key, row.day)
  }
  return [...firstDay.values()].sort()[n - 1]
}

// The first day a ring's own level reached `level`.
export function ringLevelDay(rows: readonly RelicRow[], ring: XpRing, level: number): string | undefined {
  let xp = 0
  for (const row of [...rows].filter((r) => r.ring === ring).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))) {
    xp += row.amount
    if (levelOf(xp).level >= level) return row.day
  }
  return undefined
}

const earlier = (a: string | undefined, b: string | undefined): string | undefined =>
  a === undefined ? b : b === undefined ? a : a < b ? a : b

// The relics earned as of the end of `until`, in display order, each with the day
// it was first earned. `mark` is the phone's high-water mark (relic id → day): a
// relic in it is kept even if the data behind it is gone, and keeps the earliest day.
export function relicsAsOf(input: RelicInput, until: string, mark: Readonly<Record<string, string>> = {}): Relic[] {
  const gains = input.gains.filter((gain) => gain.day <= until)
  const days = new Map<string, string>()
  const set = (id: string, day: string | undefined): void => {
    if (day !== undefined) days.set(id, day)
  }
  const first = gains.map((gain) => gain.day).sort()[0]
  set('first_step', first)
  const levelDays = levelFirstDays(gains)
  for (const n of GLOBAL_LEVELS) set(`level_${n}`, levelDays.get(n))
  for (const ring of XP_RINGS) set(`ring_${ring}_${RING_LEVEL}`, ringLevelDay(gains, ring, RING_LEVEL))
  const walk = streakWalk({ ...input.streak, today: until }, STREAKS)
  for (const n of STREAKS) set(`streak_${n}`, walk.reachedOn.get(n))
  for (const n of BATTLES) set(`battles_${n}`, nthDay(gains, 'battle_won', n))
  for (const n of SESSIONS) set(`sessions_${n}`, nthDay(gains, 'workout', n))
  for (const n of LESSONS) set(`lessons_${n}`, nthDay(gains, 'lesson', n))
  const out: Relic[] = []
  for (const def of RELICS) {
    const day = earlier(days.get(def.id), mark[def.id])
    if (day !== undefined) out.push({ ...def, day })
  }
  return out
}

// The mark to keep after a read: what was kept, plus every relic earned now.
// Null when nothing is new (nothing to write).
export function raiseRelicMark(
  mark: Readonly<Record<string, string>>,
  relics: readonly Relic[],
): Record<string, string> | null {
  let changed = false
  const next: Record<string, string> = { ...mark }
  for (const relic of relics) {
    const kept = next[relic.id]
    if (kept === undefined || relic.day < kept) {
      next[relic.id] = relic.day
      changed = true
    }
  }
  return changed ? next : null
}
