import { describe, expect, it } from 'vitest'
import {
  EQUIPMENT_SLOTS,
  ITEMS,
  RARITIES,
  SHARPEN_MAX_LEVEL,
  SLOT_RING,
  chapterFacts,
  chapterFactLines,
  chapterTemplate,
  comfortOf,
  effectiveRestDays,
  equipSourceId,
  fullRestMonthDay,
  gearNames,
  intentSourceId,
  intentionOf,
  intentionRing,
  isMarkSource,
  lockedItems,
  ownedItemsAsOf,
  parseEquipSourceId,
  parseIntentSourceId,
  planEquip,
  raiseEquipmentMark,
  recentlyGained,
  restDaysToStart,
  restQuota,
  sharpness,
  steadyWeeksDay,
  streakState,
  validateChapter,
  wornFrom,
  type EquipmentInput,
  type RelicRow,
  type XpRing,
} from '@nexus/types'

// 2026-01-05 is a Monday.
const day = (n: number): string => new Date(Date.UTC(2026, 0, 5 + n)).toISOString().slice(0, 10)

const row = (d: number, ring: XpRing, amount: number, source = 'habit', sourceId?: string): RelicRow => ({
  day: day(d),
  ring,
  amount,
  source,
  ...(sourceId === undefined ? {} : { sourceId }),
})

const inputOf = (gains: RelicRow[], restDays: string[] = [], battles: EquipmentInput['battles'] = []): EquipmentInput => {
  const dayXp = new Map<string, number>()
  for (const r of gains) dayXp.set(r.day, (dayXp.get(r.day) ?? 0) + r.amount)
  return { gains, streak: { dayXp, restDays, today: day(400) }, battles }
}
const idsOf = (input: EquipmentInput, until = day(400), mark = {}): string[] =>
  ownedItemsAsOf(input, until, mark).map((item) => item.id)

describe('the catalogue', () => {
  it('has one slot per ring, five slots, four rarities', () => {
    expect(EQUIPMENT_SLOTS).toHaveLength(5)
    expect(new Set(EQUIPMENT_SLOTS.map((slot) => SLOT_RING[slot])).size).toBe(5)
    expect(RARITIES).toEqual(['common', 'rare', 'epic', 'legendary'])
  })

  it('gives every item a unique id, a known slot and rarity, and a written way to earn it', () => {
    expect(new Set(ITEMS.map((item) => item.id)).size).toBe(ITEMS.length)
    for (const item of ITEMS) {
      expect(EQUIPMENT_SLOTS).toContain(item.slot)
      expect(RARITIES).toContain(item.rarity)
      expect(item.earns.length).toBeGreaterThan(5)
    }
  })

  it('has no item for sale, no chest and no luck: ownership is a pure function of the data', () => {
    const input = inputOf([row(0, 'feu', 200, 'battle_won', 'b1')])
    expect(idsOf(input)).toEqual(idsOf(input))
    expect(ITEMS.some((item) => /hasard|coffre|butin/i.test(`${item.line} ${item.earns}`))).toBe(false)
  })

  it('asks for nothing about volume, weight, calories or tiredness', () => {
    for (const item of ITEMS) expect(`${item.earns} ${item.line}`).not.toMatch(/kilo|poids|calorie|fatigue|volume/i)
  })

  it('keeps the legendary ones for the long milestones (100-day streak, a year of retreats)', () => {
    const legendary = ITEMS.filter((item) => item.rarity === 'legendary').map((item) => item.id)
    expect(legendary.sort()).toEqual(['bouclier_cent_jours', 'braise_de_l_annee'])
  })
})

describe('what is owned', () => {
  it('owns nothing at the start', () => {
    expect(ownedItemsAsOf(inputOf([row(0, 'terre', 8)]), day(0))).toEqual([])
    expect(lockedItems([])).toHaveLength(ITEMS.length)
  })

  it('gives the first blade for the first battle won, the day it was won', () => {
    const input = inputOf([row(3, 'feu', 200, 'battle_won', 'b1')])
    expect(ownedItemsAsOf(input, day(2))).toEqual([])
    const owned = ownedItemsAsOf(input, day(5))
    expect(owned.find((item) => item.id === 'lame_premier_combat')?.day).toBe(day(3))
    expect(owned.find((item) => item.id === 'lame_trois_duels')).toBeUndefined()
  })

  it('counts a battle won whatever XP the cap left it', () => {
    const input = inputOf([row(0, 'feu', 0, 'battle_won', 'b1')])
    expect(idsOf(input)).toContain('lame_premier_combat')
  })

  it('gives each won battle its own trophy, named after it with Mel’s reward', () => {
    const input = inputOf(
      [row(1, 'feu', 200, 'battle_won', 'b1'), row(9, 'feu', 200, 'battle_won', 'b2')],
      [],
      [
        { id: 'b1', title: 'Courir 10 km', reward: 'Un week-end en montagne' },
        { id: 'b2', title: 'Finir le livre', reward: null },
      ],
    )
    const trophies = ownedItemsAsOf(input, day(20)).filter((item) => item.id.startsWith('battle:'))
    expect(trophies.map((item) => item.id)).toEqual(['battle:b1', 'battle:b2'])
    expect(trophies[0]).toMatchObject({ slot: 'weapon', rarity: 'rare', day: day(1) })
    expect(trophies[0]!.name).toContain('Courir 10 km')
    expect(trophies[0]!.line).toContain('Un week-end en montagne')
    expect(trophies[1]!.line).not.toContain('«')
  })

  it('keeps a trophy and its words when the battle is deleted', () => {
    const first = ownedItemsAsOf(
      inputOf([row(1, 'feu', 200, 'battle_won', 'b1')], [], [{ id: 'b1', title: 'Courir 10 km', reward: 'Montagne' }]),
      day(20),
    )
    const mark = raiseEquipmentMark({}, first)!
    const later = ownedItemsAsOf(inputOf([]), day(30), mark)
    const trophy = later.find((item) => item.id === 'battle:b1')
    expect(trophy?.name).toContain('Courir 10 km')
    expect(trophy?.line).toContain('Montagne')
    expect(trophy?.day).toBe(day(1))
  })

  it('gives the 7th-day shield after 4 weeks in a row with 5 active days', () => {
    const gains: RelicRow[] = []
    for (let week = 0; week < 4; week += 1) for (let d = 0; d < 5; d += 1) gains.push(row(week * 7 + d, 'terre', 8))
    const owned = ownedItemsAsOf(inputOf(gains), day(40))
    expect(owned.find((item) => item.id === 'bouclier_septieme_jour')?.day).toBe(day(3 * 7 + 4))
  })

  it('does not give the shield when a week is missed, or for XP of 0', () => {
    const gains: RelicRow[] = []
    for (const week of [0, 1, 3, 4]) for (let d = 0; d < 5; d += 1) gains.push(row(week * 7 + d, 'terre', 8))
    expect(idsOf(inputOf(gains))).not.toContain('bouclier_septieme_jour')
    expect(steadyWeeksDay([row(0, 'terre', 0)], 1, 1)).toBeUndefined()
  })

  it('gives the grimoire at 25 distinct lessons and the atlas at 100', () => {
    const lessons = (n: number): RelicRow[] => Array.from({ length: n }, (_, i) => row(i, 'eau', 25, 'lesson', `l${i}`))
    expect(idsOf(inputOf(lessons(24)))).not.toContain('grimoire_25_lecons')
    expect(idsOf(inputOf(lessons(25)))).toContain('grimoire_25_lecons')
    expect(idsOf(inputOf(lessons(99)))).not.toContain('atlas_du_lettre')
    expect(idsOf(inputOf(lessons(100)))).toContain('atlas_du_lettre')
  })

  it('gives the cloak at 10 people or sources met, the phoenix feather at 30', () => {
    const met = (n: number): RelicRow[] =>
      Array.from({ length: n }, (_, i) => row(i, 'vent', 15, i % 2 ? 'person' : 'source', `m${i}`))
    expect(idsOf(inputOf(met(9)))).not.toContain('cape_du_voyageur')
    expect(idsOf(inputOf(met(10)))).toContain('cape_du_voyageur')
    expect(idsOf(inputOf(met(29)))).not.toContain('plume_de_phenix')
    expect(idsOf(inputOf(met(30)))).toContain('plume_de_phenix')
  })

  it('gives the ash of the first retreat, and the ember of the year at 12 retreats', () => {
    const retreats = (n: number): RelicRow[] =>
      Array.from({ length: n }, (_, i) => row(i * 30, 'vide', 150, 'retreat', `2026-${i + 1}`))
    expect(idsOf(inputOf(retreats(1)))).toContain('cendre_premiere_retraite')
    expect(idsOf(inputOf(retreats(11)))).not.toContain('braise_de_l_annee')
    expect(idsOf(inputOf(retreats(12)))).toContain('braise_de_l_annee')
  })

  it('gives the hourglass at level 5 of the Vide', () => {
    const owned = ownedItemsAsOf(inputOf([row(0, 'vide', 100), row(10, 'vide', 10000)]), day(20))
    expect(owned.find((item) => item.id === 'sablier')?.day).toBe(day(10))
    expect(idsOf(inputOf([row(0, 'terre', 5000)]))).not.toContain('sablier')
  })

  it('gives the 100-day shield (legendary) for a 100-day streak', () => {
    const gains = Array.from({ length: 100 }, (_, i) => row(i, 'terre', 12))
    const owned = ownedItemsAsOf(inputOf(gains), day(150))
    expect(owned.find((item) => item.id === 'bouclier_cent_jours')?.day).toBe(day(99))
    expect(owned.find((item) => item.id === 'bouclier_cent_jours')?.rarity).toBe('legendary')
  })

  it('gives a purely cosmetic camp amulet for a month of full Repos, never a penalty', () => {
    const rests = Array.from({ length: 7 }, (_, i) => `2026-03-${String(i + 1).padStart(2, '0')}`)
    expect(fullRestMonthDay(rests, '2026-03-31')).toBe('2026-03-07')
    expect(fullRestMonthDay(rests.slice(0, 6), '2026-03-31')).toBeUndefined()
    expect(fullRestMonthDay(rests, '2026-03-05')).toBeUndefined()
    const camp = ITEMS.find((item) => item.id === 'amulette_du_camp')!
    expect(camp.effect).toBeUndefined()
    expect(camp.title).toBeTruthy()
    expect(idsOf(inputOf([], rests))).toContain('amulette_du_camp')
  })

  it('never counts the quest bonus as an activity', () => {
    const gains: RelicRow[] = []
    for (let week = 0; week < 4; week += 1) for (let d = 0; d < 5; d += 1) gains.push(row(week * 7 + d, 'terre', 40, 'quest'))
    expect(idsOf(inputOf(gains))).not.toContain('bouclier_septieme_jour')
  })
})

describe('an item is kept for good', () => {
  it('keeps an item whose source was deleted, with its earliest day', () => {
    const owned = ownedItemsAsOf(inputOf([row(3, 'feu', 200, 'battle_won', 'b1')]), day(10))
    const mark = raiseEquipmentMark({}, owned)!
    expect(raiseEquipmentMark(mark, owned)).toBeNull()
    const after = ownedItemsAsOf(inputOf([]), day(50), mark)
    expect(after.map((item) => item.id)).toContain('lame_premier_combat')
    expect(after.find((item) => item.id === 'lame_premier_combat')?.day).toBe(day(3))
  })

  it('moves a mark to an earlier day when the data shows one', () => {
    const owned = ownedItemsAsOf(inputOf([row(2, 'feu', 200, 'battle_won', 'b1')]), day(10))
    const next = raiseEquipmentMark({ lame_premier_combat: { day: day(5) } }, owned)
    expect(next?.lame_premier_combat?.day).toBe(day(2))
  })

  it('announces an item for two days after it is gained', () => {
    const owned = ownedItemsAsOf(inputOf([row(3, 'feu', 200, 'battle_won', 'b1')]), day(10))
    expect(recentlyGained(owned, day(5)).map((item) => item.id)).toContain('lame_premier_combat')
    expect(recentlyGained(owned, day(6))).toEqual([])
  })
})

describe('wearing and swapping', () => {
  const owned = ownedItemsAsOf(
    inputOf([
      row(0, 'feu', 200, 'battle_won', 'b1'),
      row(1, 'feu', 200, 'battle_won', 'b2'),
      row(2, 'feu', 200, 'battle_won', 'b3'),
      ...Array.from({ length: 25 }, (_, i) => row(i, 'eau', 25, 'lesson', `l${i}`)),
    ]),
    day(60),
  )

  it('wears an owned item in its own slot, and swaps for free', () => {
    const first = planEquip(owned, {}, 'weapon', 'lame_premier_combat')
    expect(first).toEqual({ ok: true, slot: 'weapon', itemId: 'lame_premier_combat', unchanged: false })
    const worn = wornFrom([{ slot: 'weapon', itemId: 'lame_premier_combat', day: day(5), at: 1 }], owned)
    expect(planEquip(owned, worn, 'weapon', 'lame_premier_combat')).toMatchObject({ ok: true, unchanged: true })
    expect(planEquip(owned, worn, 'weapon', 'lame_trois_duels')).toMatchObject({ ok: true, unchanged: false })
  })

  it('refuses an item that is not owned or does not fit the slot', () => {
    expect(planEquip(owned, {}, 'shield', 'bouclier_cent_jours')).toEqual({ ok: false, reason: 'not_owned' })
    expect(planEquip(owned, {}, 'shield', 'lame_premier_combat')).toEqual({ ok: false, reason: 'wrong_slot' })
  })

  it('takes an item off with null', () => {
    const worn = wornFrom([{ slot: 'weapon', itemId: 'lame_premier_combat', day: day(5), at: 1 }], owned)
    expect(planEquip(owned, worn, 'weapon', null)).toMatchObject({ ok: true, itemId: null, unchanged: false })
    expect(planEquip(owned, {}, 'weapon', null)).toMatchObject({ ok: true, unchanged: true })
  })

  it('keeps the latest mark per slot and ignores what is not owned or in the wrong slot', () => {
    const worn = wornFrom(
      [
        { slot: 'weapon', itemId: 'lame_premier_combat', day: day(5), at: 10 },
        { slot: 'weapon', itemId: 'lame_trois_duels', day: day(6), at: 20 },
        { slot: 'weapon', itemId: 'lame_premier_combat', day: day(4), at: 5 },
        { slot: 'shield', itemId: 'bouclier_cent_jours', day: day(6), at: 30 },
        { slot: 'shield', itemId: 'lame_premier_combat', day: day(6), at: 31 },
        { slot: 'grimoire', itemId: 'grimoire_25_lecons', day: day(7), at: 1 },
      ],
      owned,
    )
    expect(worn.weapon).toEqual({ itemId: 'lame_trois_duels', since: day(6) })
    expect(worn.shield).toBeUndefined()
    expect(worn.grimoire?.itemId).toBe('grimoire_25_lecons')
  })

  it('writes and reads back the marks of the ledger', () => {
    expect(parseEquipSourceId(equipSourceId('weapon', 'battle:abc'))).toEqual({ slot: 'weapon', itemId: 'battle:abc' })
    expect(parseEquipSourceId('nothing')).toBeNull()
    expect(parseEquipSourceId('sword:x')).toBeNull()
    expect(parseIntentSourceId(intentSourceId('2026-01-05', 'sablier'))).toEqual({
      weekStart: '2026-01-05',
      itemId: 'sablier',
    })
    expect(parseIntentSourceId('2026-01:x')).toBeNull()
    expect(isMarkSource('equip')).toBe(true)
    expect(isMarkSource('intent')).toBe(true)
  })

  it('has an optional intention per week, the latest owned one', () => {
    const week = day(0)
    const entries = [
      { weekStart: week, itemId: 'lame_premier_combat', at: 1 },
      { weekStart: week, itemId: 'lame_trois_duels', at: 2 },
      { weekStart: day(7), itemId: 'grimoire_25_lecons', at: 3 },
      { weekStart: week, itemId: 'plume_de_phenix', at: 9 },
    ]
    expect(intentionOf(entries, week, owned)?.id).toBe('lame_trois_duels')
    expect(intentionOf([], week, owned)).toBeNull()
    expect(intentionRing(intentionOf(entries, week, owned))).toBe('feu')
    expect(intentionRing(null)).toBeNull()
  })
})

describe('sharpening', () => {
  const regularWeek = (week: number): RelicRow[] => [0, 1, 2].map((d) => row(week * 7 + d, 'feu', 30, 'battle_step', `s${week}-${d}`))

  it('starts at level 1 and gains a level every 2 regular weeks of the item’s ring', () => {
    const gains = [...regularWeek(0), ...regularWeek(1), ...regularWeek(2), ...regularWeek(3)]
    expect(sharpness(gains, 'feu', day(0), day(30)).level).toBe(3)
    expect(sharpness(gains.slice(0, 3), 'feu', day(0), day(30))).toMatchObject({ level: 1, regularWeeks: 1, nextIn: 1 })
  })

  it('ignores other rings, days before it was worn, and weeks with too few days', () => {
    const other = [0, 1, 2].map((d) => row(d, 'terre', 30))
    expect(sharpness(other, 'feu', day(0), day(30)).regularWeeks).toBe(0)
    expect(sharpness(regularWeek(0), 'feu', day(3), day(30)).regularWeeks).toBe(0)
    expect(sharpness([row(0, 'feu', 30), row(1, 'feu', 30)], 'feu', day(0), day(30)).regularWeeks).toBe(0)
  })

  it('counts a Repos day as an active day, so a pause never costs a level', () => {
    const gains = [row(0, 'feu', 30), row(1, 'feu', 30)]
    expect(sharpness(gains, 'feu', day(0), day(30), [day(2)]).regularWeeks).toBe(1)
  })

  it('counts nextIn from the level shown when it comes from the floor', () => {
    // 1 regular week derives level 1, but the floor says level 4: next level needs 4 * 2 = 8 weeks in all.
    const one = sharpness(regularWeek(0), 'feu', day(0), day(30), [], 4)
    expect(one).toMatchObject({ level: 4, regularWeeks: 1, nextIn: 7 })
    // Never below 1, even when the weeks already exceed the floor's next threshold.
    expect(sharpness([], 'feu', day(0), day(30), [], 2).nextIn).toBe(4)
  })

  it('never goes below the level already reached, and stops at the maximum', () => {
    expect(sharpness([], 'feu', day(0), day(30), [], 4).level).toBe(4)
    const many = Array.from({ length: 60 }, (_, w) => regularWeek(w)).flat()
    const top = sharpness(many, 'feu', day(0), day(500))
    expect(top.level).toBe(SHARPEN_MAX_LEVEL)
    expect(top.nextIn).toBeNull()
  })
})

describe('comfort — bounded, and only while worn', () => {
  it('gives nothing without the items', () => {
    expect(comfortOf([])).toEqual({ restPerMonth: 7, rebirthCooldownDays: 14, mapLevelBonus: 0 })
  })

  it('wires the hourglass, the phoenix feather and the map', () => {
    expect(comfortOf(['sablier']).restPerMonth).toBe(8)
    expect(comfortOf(['plume_de_phenix']).rebirthCooldownDays).toBe(10)
    expect(comfortOf(['atlas_du_lettre']).mapLevelBonus).toBe(1)
    expect(comfortOf(['lame_premier_combat'])).toEqual(comfortOf([]))
  })

  it('takes the 8th Repos day only when the Sablier is worn, and keeps it once taken off', () => {
    const rests = Array.from({ length: 8 }, (_, i) => `2026-03-${String(i + 1).padStart(2, '0')}`)
    expect(effectiveRestDays(rests, 7).size).toBe(7)
    expect(restQuota(rests.slice(0, 7), '2026-03-20').left).toBe(0)
    expect(restQuota(rests.slice(0, 7), '2026-03-20', 8).left).toBe(1)
    expect(restDaysToStart(rests.slice(0, 7), '2026-03-20', 3, 8)).toEqual(['2026-03-20'])
    expect(restDaysToStart(rests.slice(0, 7), '2026-03-20', 3)).toEqual([])
    // Regression: 8 rest marks written with the Sablier still protect the streak after it is
    // taken off (past days are judged with the ceiling, not the current quota).
    const dayXp = new Map([['2026-03-01', 20]])
    const after = streakState({ dayXp, restDays: rests, today: '2026-03-10' })
    expect(after.broken?.breakDay).toBe('2026-03-09')
    const without = streakState({ dayXp, restDays: rests, rebirthCooldownDays: 14, today: '2026-03-10' })
    expect(without.broken).toEqual(after.broken)
    expect(effectiveRestDays([...rests, '2026-03-09']).size).toBe(8)
  })
})

describe('the weekly chapter names the gear', () => {
  const basis = {
    weekStart: day(0),
    sessions: 2,
    lessons: 3,
    battleSteps: 0,
    battlesWon: 0,
    questGoals: 0,
    questReached: 0,
    streak: 4,
    restDays: 0,
    level: 6,
    regionId: 'seuil',
    newRegionIds: [],
  }

  it('keeps the facts without gear working as before', () => {
    const facts = chapterFacts(basis)
    expect(facts.gear).toEqual([])
    expect(facts.intention).toBeNull()
    expect(chapterFactLines(facts).join('\n')).not.toContain('Objets')
  })

  it('tells the worn items by name, never Mel’s own battle words', () => {
    const owned = ownedItemsAsOf(
      inputOf(
        [row(0, 'feu', 200, 'battle_won', 'b1'), ...Array.from({ length: 25 }, (_, i) => row(i, 'eau', 25, 'lesson', `l${i}`))],
        [],
        [{ id: 'b1', title: 'Mon projet secret', reward: 'Une surprise' }],
      ),
      day(60),
    )
    const trophy = owned.find((item) => item.id === 'battle:b1')!
    const grimoire = owned.find((item) => item.id === 'grimoire_25_lecons')!
    const gear = gearNames([trophy, grimoire])
    expect(gear.join(' ')).not.toContain('secret')
    const facts = chapterFacts({ ...basis, gear, intention: gearNames([grimoire])[0]! })
    const lines = chapterFactLines(facts).join('\n')
    expect(lines).toContain('Grimoire des 25 leçons')
    expect(lines).toContain('un trophée de duel')
    // The fixed name holds a number: it is one the facts give, so the text stays valid.
    const text = chapterTemplate(facts)
    expect(text).toContain('Grimoire des 25 leçons')
    expect(validateChapter(text, facts).ok).toBe(true)
    expect(validateChapter('Le voyageur porte le Grimoire des 25 leçons.', facts).ok).toBe(true)
    expect(validateChapter('Le voyageur a lu 31 leçons.', facts).ok).toBe(false)
  })
})
