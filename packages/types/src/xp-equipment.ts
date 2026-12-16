// Epic 31 (Story 31.7) — equipment.
// Pure and derived: which objects Mel owns is worked out from the ledger and the
// data (like the relics), nothing is rolled and nothing is dropped by chance: every
// item has ONE written milestone, and its rarity is decided by that milestone.
// An item is Mel's for good (a local high-water mark keeps it, even if the data
// behind it is deleted); it never wears out. What is worn is a small synced mark
// in the ledger (`equip`, see xp-streak.ts), swapped for free at any time.
//
// No XP bonus from an item (Mel, 2026-12-09): it changes the story (the weekly
// chapter names it), a bounded comfort (three items) or a title. Health first: no
// item asks for volume, weight lost, calories or training through tiredness; the
// one made of Repos is cosmetic, so a pause is never felt as a failure.
// Every number is a STARTING VALUE, tuned by playing.

import { XP_RINGS, type XpRing } from './xp-rules'
import { nthDay, ringLevelDay, type RelicRow } from './xp-refuge'
import { streakWalk } from './xp-adventure'
import { isBonusSource } from './xp-yesterday'
import {
  addDay,
  daySpan,
  effectiveRestDays,
  mondayOf,
  REBIRTH_COOLDOWN_DAYS,
  REST_DAYS_BONUS_MAX,
  REST_DAYS_PER_MONTH,
  type StreakInput,
} from './xp-streak'

// ---------------------------------------------------------------- the slots

export const EQUIPMENT_SLOTS = ['weapon', 'shield', 'grimoire', 'cloak', 'amulet'] as const
export type EquipmentSlot = (typeof EQUIPMENT_SLOTS)[number]

// One slot per ring.
export const SLOT_RING: Record<EquipmentSlot, XpRing> = {
  weapon: 'feu',
  shield: 'terre',
  grimoire: 'eau',
  cloak: 'vent',
  amulet: 'vide',
}

export const isEquipmentSlot = (value: string): value is EquipmentSlot =>
  (EQUIPMENT_SLOTS as readonly string[]).includes(value)

export const RARITIES = ['common', 'rare', 'epic', 'legendary'] as const
export type Rarity = (typeof RARITIES)[number]

// A bounded comfort an equipped item gives, wired where the feature exists.
export type ItemEffect = 'rest_plus_one' | 'rebirth_ten' | 'map_one_earlier'

export const COMFORT = {
  // Sablier: one more day of Repos a month.
  restDaysBonus: REST_DAYS_BONUS_MAX,
  // Plume de phénix: Renaissance every 10 days instead of 14.
  rebirthCooldownDays: 10,
  // Carte: a map region opens one level earlier.
  mapLevelBonus: 1,
} as const

// ---------------------------------------------------------------- the catalogue

export interface ItemDef {
  id: string
  slot: EquipmentSlot
  rarity: Rarity
  name: string
  line: string
  // What earns it, in one sentence (shown while it is still locked).
  earns: string
  // A cosmetic line for an item with no effect.
  title?: string
  effect?: ItemEffect
}

// Milestones (starting values).
export const STEADY_WEEK_DAYS = 5
export const STEADY_WEEKS = 4
const PEOPLE_COMMON = 10
const PEOPLE_RARE = 30
const LESSONS_COMMON = 25
const LESSONS_EPIC = 100
const BATTLES_RARE = 3
const RETREATS_LEGENDARY = 12
const STREAK_LEGENDARY = 100
const SABLIER_RING_LEVEL = 5

// In the order they are shown, slot by slot, from the first to the rarest.
export const ITEMS: readonly ItemDef[] = [
  {
    id: 'lame_premier_combat',
    slot: 'weapon',
    rarity: 'common',
    name: 'Lame du premier combat',
    line: 'Forgée le jour où un but daté a été atteint.',
    earns: 'Gagner un premier duel (un projet à échéance).',
    title: 'Porteur de la première lame',
  },
  {
    id: 'lame_trois_duels',
    slot: 'weapon',
    rarity: 'rare',
    name: 'Lame des trois duels',
    line: 'Trois buts datés, trois fois la même main.',
    earns: `Gagner ${BATTLES_RARE} duels.`,
    title: 'Lame éprouvée',
  },
  {
    id: 'bouclier_septieme_jour',
    slot: 'shield',
    rarity: 'rare',
    name: 'Bouclier du septième jour',
    line: 'Un rythme tenu, semaine après semaine.',
    earns: `${STEADY_WEEKS} semaines de suite avec au moins ${STEADY_WEEK_DAYS} jours actifs.`,
    title: 'Gardien du rythme',
  },
  {
    id: 'bouclier_cent_jours',
    slot: 'shield',
    rarity: 'legendary',
    name: 'Bouclier des cent jours',
    line: 'Cent jours de suite : la patience faite métal.',
    earns: `Une série de ${STREAK_LEGENDARY} jours.`,
    title: 'Celui des cent jours',
  },
  {
    id: 'grimoire_25_lecons',
    slot: 'grimoire',
    rarity: 'common',
    name: `Grimoire des ${LESSONS_COMMON} leçons`,
    line: 'Des pages couvertes d’une écriture qui s’affermit.',
    earns: `Lire ${LESSONS_COMMON} leçons.`,
    title: 'Lecteur assidu',
  },
  {
    id: 'atlas_du_lettre',
    slot: 'grimoire',
    rarity: 'epic',
    name: 'Atlas du lettré',
    line: 'Les routes du savoir y sont dessinées, la carte s’ouvre plus tôt.',
    earns: `Lire ${LESSONS_EPIC} leçons.`,
    effect: 'map_one_earlier',
  },
  {
    id: 'cape_du_voyageur',
    slot: 'cloak',
    rarity: 'common',
    name: 'Cape du voyageur',
    line: 'Poussiéreuse de plusieurs routes.',
    earns: `Rencontrer ${PEOPLE_COMMON} personnes ou sources.`,
    title: 'Voyageur des routes',
  },
  {
    id: 'plume_de_phenix',
    slot: 'cloak',
    rarity: 'rare',
    name: 'Plume de phénix',
    line: 'Ce qui s’est brisé se reprend plus vite.',
    earns: `Rencontrer ${PEOPLE_RARE} personnes ou sources.`,
    effect: 'rebirth_ten',
  },
  {
    id: 'cendre_premiere_retraite',
    slot: 'amulet',
    rarity: 'rare',
    name: 'Cendre de la première retraite',
    line: 'Ce qui reste d’un mois regardé en face.',
    earns: 'Faire une première retraite du mois.',
    title: 'Veilleur de cendre',
  },
  {
    id: 'sablier',
    slot: 'amulet',
    rarity: 'common',
    name: 'Sablier',
    line: 'Le temps s’y écoule un peu plus lentement : un jour de repos de plus par mois.',
    earns: `Atteindre le niveau ${SABLIER_RING_LEVEL} du Vide.`,
    effect: 'rest_plus_one',
  },
  {
    id: 'amulette_du_camp',
    slot: 'amulet',
    rarity: 'common',
    name: 'Amulette du camp',
    line: 'Un repos pris en entier est un repos bien pris.',
    earns: `Prendre tout son quota de Repos du mois (${REST_DAYS_PER_MONTH} jours).`,
    title: 'Habitué du camp',
  },
  {
    id: 'braise_de_l_annee',
    slot: 'amulet',
    rarity: 'legendary',
    name: 'Braise de l’année',
    line: 'Douze mois regardés en face, une braise qui ne s’éteint pas.',
    earns: `${RETREATS_LEGENDARY} retraites du mois.`,
    title: 'Gardien de la braise',
  },
]

export const itemById = (id: string): ItemDef | null => ITEMS.find((item) => item.id === id) ?? null

// A won battle gives its own object (weapon slot, rare), named after the battle,
// with Mel's own reward text on it.
export const TROPHY_PREFIX = 'battle:'
export const TROPHY_RARITY: Rarity = 'rare'
const TROPHY_EARNS = 'Gagner ce duel.'
const TROPHY_FALLBACK_LINE = 'Un duel gagné, gardé en souvenir.'

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text)

// ---------------------------------------------------------------- what is owned

export interface BattleInfo {
  id: string
  title: string
  reward: string | null
}

export interface EquipmentInput {
  gains: readonly RelicRow[]
  streak: StreakInput
  battles?: readonly BattleInfo[]
}

export interface OwnedItem extends ItemDef {
  // The day it was first earned.
  day: string
}

// What the phone keeps: id → the day (and, for a trophy, its words, so it
// survives the deletion of the battle). Never lowered, never removed.
export type EquipmentMark = Record<string, { day: string; name?: string; line?: string }>

const earlier = (a: string | undefined, b: string | undefined): string | undefined =>
  a === undefined ? b : b === undefined ? a : a < b ? a : b

// The day the first `weeks` weeks in a row each had `perWeek` active days was
// completed (the day of the perWeek-th active day of the last week).
export function steadyWeeksDay(
  rows: readonly Pick<RelicRow, 'day' | 'amount'>[],
  perWeek: number,
  weeks: number,
): string | undefined {
  const byWeek = new Map<string, Set<string>>()
  for (const row of rows) {
    if (row.amount <= 0) continue
    const monday = mondayOf(row.day)
    const days = byWeek.get(monday) ?? new Set<string>()
    days.add(row.day)
    byWeek.set(monday, days)
  }
  let run = 0
  let previous = ''
  for (const monday of [...byWeek.keys()].sort()) {
    const days = [...byWeek.get(monday)!].sort()
    if (days.length < perWeek) {
      run = 0
      previous = ''
      continue
    }
    run = previous !== '' && addDay(previous, 7) === monday ? run + 1 : 1
    previous = monday
    if (run >= weeks) return days[perWeek - 1]
  }
  return undefined
}

// The first day a calendar month held its full quota of Repos days.
export function fullRestMonthDay(restDays: Iterable<string>, until: string): string | undefined {
  const byMonth = new Map<string, string[]>()
  for (const day of effectiveRestDays(restDays)) {
    if (day > until) continue
    const list = byMonth.get(day.slice(0, 7)) ?? []
    list.push(day)
    byMonth.set(day.slice(0, 7), list)
  }
  let found: string | undefined
  for (const days of byMonth.values()) {
    if (days.length >= REST_DAYS_PER_MONTH) found = earlier(found, days.sort()[REST_DAYS_PER_MONTH - 1])
  }
  return found
}

// The items owned as of the end of `until`, in catalogue order then the trophies
// (by day), each with the day it was first earned. `mark` keeps what was already
// earned, whatever happened to the data.
export function ownedItemsAsOf(
  input: EquipmentInput,
  until: string,
  mark: Readonly<EquipmentMark> = {},
): OwnedItem[] {
  const gains = input.gains.filter((gain) => gain.day <= until && !isBonusSource(gain.source))
  const days = new Map<string, string>()
  const set = (id: string, day: string | undefined): void => {
    if (day !== undefined) days.set(id, day)
  }
  set('lame_premier_combat', nthDay(gains, 'battle_won', 1))
  set('lame_trois_duels', nthDay(gains, 'battle_won', BATTLES_RARE))
  set('bouclier_septieme_jour', steadyWeeksDay(gains, STEADY_WEEK_DAYS, STEADY_WEEKS))
  const walk = streakWalk({ ...input.streak, today: until }, [STREAK_LEGENDARY])
  set('bouclier_cent_jours', walk.reachedOn.get(STREAK_LEGENDARY))
  set('grimoire_25_lecons', nthDay(gains, 'lesson', LESSONS_COMMON))
  set('atlas_du_lettre', nthDay(gains, 'lesson', LESSONS_EPIC))
  const met = gains
    .filter((gain) => gain.source === 'person' || gain.source === 'source')
    .map((gain) => ({ ...gain, source: 'met', sourceId: `${gain.source}:${gain.sourceId ?? gain.day}` }))
  set('cape_du_voyageur', nthDay(met, 'met', PEOPLE_COMMON))
  set('plume_de_phenix', nthDay(met, 'met', PEOPLE_RARE))
  set('cendre_premiere_retraite', nthDay(gains, 'retreat', 1))
  set('sablier', ringLevelDay(gains, 'vide', SABLIER_RING_LEVEL))
  set('amulette_du_camp', fullRestMonthDay(input.streak.restDays ?? [], until))
  set('braise_de_l_annee', nthDay(gains, 'retreat', RETREATS_LEGENDARY))

  const out: OwnedItem[] = []
  for (const def of ITEMS) {
    const day = earlier(days.get(def.id), mark[def.id]?.day)
    if (day !== undefined) out.push({ ...def, day })
  }

  // Trophies: one per battle won, the first day it was won.
  const info = new Map((input.battles ?? []).map((battle) => [battle.id, battle] as const))
  const wonDay = new Map<string, string>()
  for (const gain of gains) {
    if (gain.source !== 'battle_won' || gain.sourceId === undefined) continue
    const id = `${TROPHY_PREFIX}${gain.sourceId}`
    wonDay.set(id, earlier(wonDay.get(id), gain.day)!)
  }
  const trophyIds = new Set([...wonDay.keys(), ...Object.keys(mark).filter((id) => id.startsWith(TROPHY_PREFIX))])
  const trophies: OwnedItem[] = []
  for (const id of trophyIds) {
    const day = earlier(wonDay.get(id), mark[id]?.day)
    if (day === undefined) continue
    const battle = info.get(id.slice(TROPHY_PREFIX.length))
    const name = battle ? `Trophée : ${clip(battle.title.trim(), 60)}` : (mark[id]?.name ?? 'Trophée d’un duel')
    const reward = battle?.reward?.trim()
    const line = battle ? (reward ? `« ${clip(reward, 140)} »` : TROPHY_FALLBACK_LINE) : (mark[id]?.line ?? TROPHY_FALLBACK_LINE)
    trophies.push({
      id,
      slot: 'weapon',
      rarity: TROPHY_RARITY,
      name,
      line,
      earns: TROPHY_EARNS,
      day,
    })
  }
  trophies.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.id.localeCompare(b.id)))
  // A trophy keeps the words it had when it was won (the battle may be renamed).
  return [...out, ...trophies]
}

// The mark to keep after a read: every item owned now, with the earliest day and,
// for a trophy, its words. Null when nothing changes (nothing to write).
export function raiseEquipmentMark(mark: Readonly<EquipmentMark>, owned: readonly OwnedItem[]): EquipmentMark | null {
  let changed = false
  const next: EquipmentMark = { ...mark }
  for (const item of owned) {
    const kept = next[item.id]
    const trophy = item.id.startsWith(TROPHY_PREFIX)
    if (!kept) {
      next[item.id] = trophy ? { day: item.day, name: item.name, line: item.line } : { day: item.day }
      changed = true
    } else if (item.day < kept.day) {
      next[item.id] = { ...kept, day: item.day }
      changed = true
    }
  }
  return changed ? next : null
}

// Items still locked, with what earns each (trophies are not listed: they come
// with the battle).
export function lockedItems(owned: readonly OwnedItem[]): ItemDef[] {
  const have = new Set(owned.map((item) => item.id))
  return ITEMS.filter((item) => !have.has(item.id))
}

// Items gained in the last `days` days, for the "gained" sentence (derived from
// the day, so nothing is stored and it stays for a couple of days).
export const GAINED_SHOWN_DAYS = 2
export function recentlyGained(owned: readonly OwnedItem[], today: string): OwnedItem[] {
  return owned.filter((item) => item.day <= today && daySpan(item.day, today) <= GAINED_SHOWN_DAYS)
}

// ---------------------------------------------------------------- worn items

// One worn item as the ledger's mark holds it.
export interface EquipEntry {
  slot: EquipmentSlot
  itemId: string
  // The day it was put on.
  day: string
  // When the mark was written (ms): the latest one wins.
  at: number
}

export const equipSourceId = (slot: EquipmentSlot, itemId: string): string => `${slot}:${itemId}`

export function parseEquipSourceId(sourceId: string): { slot: EquipmentSlot; itemId: string } | null {
  const cut = sourceId.indexOf(':')
  if (cut <= 0) return null
  const slot = sourceId.slice(0, cut)
  const itemId = sourceId.slice(cut + 1)
  return isEquipmentSlot(slot) && itemId ? { slot, itemId } : null
}

export type Worn = Partial<Record<EquipmentSlot, { itemId: string; since: string }>>

// What is worn: per slot the latest mark whose item is owned and fits the slot
// (two phones may have written two; the later one wins, an unknown one is ignored).
export function wornFrom(entries: readonly EquipEntry[], owned: readonly OwnedItem[]): Worn {
  const byId = new Map(owned.map((item) => [item.id, item] as const))
  const worn: Worn = {}
  const latest = new Map<EquipmentSlot, number>()
  for (const entry of entries) {
    const item = byId.get(entry.itemId)
    if (!item || item.slot !== entry.slot) continue
    if ((latest.get(entry.slot) ?? -1) >= entry.at) continue
    latest.set(entry.slot, entry.at)
    worn[entry.slot] = { itemId: entry.itemId, since: entry.day }
  }
  return worn
}

export type EquipPlan =
  | { ok: true; slot: EquipmentSlot; itemId: string | null; unchanged: boolean }
  | { ok: false; reason: 'not_owned' | 'wrong_slot' }

// Wearing an item (or `null`: taking the slot's item off). Free, at any time; only
// an item that is owned, and in its own slot.
export function planEquip(
  owned: readonly OwnedItem[],
  worn: Worn,
  slot: EquipmentSlot,
  itemId: string | null,
): EquipPlan {
  if (itemId === null) return { ok: true, slot, itemId: null, unchanged: worn[slot] === undefined }
  const item = owned.find((one) => one.id === itemId)
  if (!item) return { ok: false, reason: 'not_owned' }
  if (item.slot !== slot) return { ok: false, reason: 'wrong_slot' }
  return { ok: true, slot, itemId, unchanged: worn[slot]?.itemId === itemId }
}

// ---------------------------------------------------------------- sharpening

// A ring's week is "regular for the item" from this many active days (a Repos day
// counts as one in every ring: a pause is never a failure).
export const SHARPEN_WEEK_ACTIVE_DAYS = 3
// One level for every this many regular weeks, from level 1, up to the max.
export const SHARPEN_EVERY_WEEKS = 2
export const SHARPEN_MAX_LEVEL = 10

export interface Sharpness {
  level: number
  regularWeeks: number
  // Regular weeks still needed for the next level, null at the max.
  nextIn: number | null
}

// The level of an item worn since `since`: regular weeks of its ring from then on.
// `restDays` are the effective Repos days. Never below `floor` (the phone's mark:
// an item put away keeps what it had gained).
export function sharpness(
  rows: ReadonlyArray<Pick<RelicRow, 'day' | 'amount' | 'ring' | 'source'>>,
  ring: XpRing,
  since: string,
  until: string,
  restDays: Iterable<string> = [],
  floor = 1,
): Sharpness {
  const active = new Map<string, Set<string>>()
  const add = (day: string): void => {
    if (day < since || day > until) return
    const monday = mondayOf(day)
    const set = active.get(monday) ?? new Set<string>()
    set.add(day)
    active.set(monday, set)
  }
  const perDay = new Map<string, number>()
  for (const row of rows) {
    if (row.ring === ring && !isBonusSource(row.source))
      perDay.set(row.day, (perDay.get(row.day) ?? 0) + row.amount)
  }
  for (const [day, amount] of perDay) if (amount > 0) add(day)
  for (const day of restDays) add(day)
  let regularWeeks = 0
  for (const days of active.values()) if (days.size >= SHARPEN_WEEK_ACTIVE_DAYS) regularWeeks += 1
  const derived = Math.min(SHARPEN_MAX_LEVEL, 1 + Math.floor(regularWeeks / SHARPEN_EVERY_WEEKS))
  const level = Math.max(derived, Math.min(SHARPEN_MAX_LEVEL, Math.max(1, floor)))
  return {
    level,
    regularWeeks,
    nextIn: level >= SHARPEN_MAX_LEVEL ? null : Math.max(1, level * SHARPEN_EVERY_WEEKS - regularWeeks),
  }
}

// ---------------------------------------------------------------- comfort

export interface Comfort {
  // The Repos days a month (base + Sablier).
  restPerMonth: number
  // Days between two Renaissances (14, or 10 with the Plume de phénix).
  rebirthCooldownDays: number
  // Levels the map opens earlier (the Carte).
  mapLevelBonus: number
}

// What the WORN items change (only items that are worn count).
export function comfortOf(wornItemIds: readonly string[]): Comfort {
  const effects = new Set(wornItemIds.map((id) => itemById(id)?.effect).filter((effect) => effect !== undefined))
  return {
    restPerMonth: REST_DAYS_PER_MONTH + (effects.has('rest_plus_one') ? COMFORT.restDaysBonus : 0),
    rebirthCooldownDays: effects.has('rebirth_ten') ? COMFORT.rebirthCooldownDays : REBIRTH_COOLDOWN_DAYS,
    mapLevelBonus: effects.has('map_one_earlier') ? COMFORT.mapLevelBonus : 0,
  }
}

// ---------------------------------------------------------------- the week's intention

export interface IntentEntry {
  weekStart: string
  itemId: string
  at: number
}

export const intentSourceId = (weekStart: string, itemId: string): string => `${weekStart}:${itemId}`

export function parseIntentSourceId(sourceId: string): { weekStart: string; itemId: string } | null {
  const cut = sourceId.indexOf(':')
  if (cut !== 10) return null
  const weekStart = sourceId.slice(0, cut)
  const itemId = sourceId.slice(cut + 1)
  return /^\d{4}-\d{2}-\d{2}$/.test(weekStart) && itemId ? { weekStart, itemId } : null
}

// The item put forward for `weekStart` (a Monday): the latest mark, if its item is
// owned. Optional: null when Mel picked none.
export function intentionOf(entries: readonly IntentEntry[], weekStart: string, owned: readonly OwnedItem[]): OwnedItem | null {
  const have = new Map(owned.map((item) => [item.id, item] as const))
  const mine = entries.filter((entry) => entry.weekStart === weekStart && have.has(entry.itemId))
  const last = mine.sort((a, b) => b.at - a.at)[0]
  return last ? (have.get(last.itemId) ?? null) : null
}

// The ring an intention points at: the ring of the item's slot. It orients the
// weekly quest (xp-quest.ts `focusRing`); null with no intention.
export const intentionRing = (item: OwnedItem | null): XpRing | null => (item ? SLOT_RING[item.slot] : null)

// What the chapter may say of the gear (item names are fixed texts, never Mel's
// own words: a trophy is told as "un trophée de duel").
export function gearNames(items: readonly OwnedItem[]): string[] {
  return items.map((item) => (item.id.startsWith(TROPHY_PREFIX) ? 'un trophée de duel' : item.name))
}

// Ring order of the slots, for the screens.
export const slotsByRing = (): EquipmentSlot[] =>
  XP_RINGS.map((ring) => EQUIPMENT_SLOTS.find((slot) => SLOT_RING[slot] === ring)!)
