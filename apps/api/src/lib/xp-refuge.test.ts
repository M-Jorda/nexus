import { describe, expect, it } from 'vitest'
import {
  BUILDINGS,
  RELICS,
  XP_RINGS,
  buildingStage,
  raiseLevelMark,
  raiseRelicMark,
  refugeState,
  relicsAsOf,
  type RelicRow,
  type StreakInput,
  type XpRing,
} from '@nexus/types'

const day = (n: number): string => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10)

const row = (d: number, ring: XpRing, amount: number, source = 'habit', sourceId?: string): RelicRow => ({
  day: day(d),
  ring,
  amount,
  source,
  ...(sourceId === undefined ? {} : { sourceId }),
})

const streakOf = (rows: readonly RelicRow[], today: string): StreakInput => {
  const dayXp = new Map<string, number>()
  for (const r of rows) dayXp.set(r.day, (dayXp.get(r.day) ?? 0) + r.amount)
  return { dayXp, today }
}

const relicsOf = (rows: RelicRow[], until: string, mark: Record<string, string> = {}) =>
  relicsAsOf({ gains: rows, streak: streakOf(rows, until) }, until, mark)

describe('the buildings', () => {
  it('has one building per ring, with stages from level 1 and increasing', () => {
    expect(BUILDINGS.map((b) => b.ring).sort()).toEqual([...XP_RINGS].sort())
    for (const b of BUILDINGS) {
      expect(b.stages[0]!.from).toBe(1)
      b.stages.forEach((s, i) => i > 0 && expect(s.from).toBeGreaterThan(b.stages[i - 1]!.from))
    }
  })

  it('follows the ring level and never goes below level 1', () => {
    const b = BUILDINGS[0]!
    expect(buildingStage(b, 0).stage).toBe(b.stages[0])
    expect(buildingStage(b, 3).stage).toBe(b.stages[0])
    expect(buildingStage(b, 4).stage).toBe(b.stages[1])
    expect(buildingStage(b, 4).next).toBe(b.stages[2])
    expect(buildingStage(b, 99).next).toBeNull()
  })

  it('builds the state from the ring levels', () => {
    const state = refugeState({ terre: 9, eau: 1, feu: 1, vent: 1, vide: 1 })
    expect(state).toHaveLength(5)
    expect(state.find((s) => s.building.id === 'forge')).toMatchObject({ level: 9 })
    expect(state.find((s) => s.building.id === 'forge')!.stage.from).toBe(8)
  })
})

describe('the relics', () => {
  it('has unique ids', () => {
    expect(new Set(RELICS.map((r) => r.id)).size).toBe(RELICS.length)
  })

  it('has none without any gain, and the first step with the first gain', () => {
    expect(relicsOf([], day(5))).toEqual([])
    const rows = [row(2, 'terre', 10)]
    expect(relicsOf(rows, day(5)).map((r) => [r.id, r.day])).toEqual([['first_step', day(2)]])
  })

  it('ignores what happens after `until`', () => {
    const rows = [row(2, 'terre', 10), row(10, 'terre', 5000)]
    expect(relicsOf(rows, day(5)).map((r) => r.id)).toEqual(['first_step'])
  })

  it('earns a ring relic at the ring level 5, on the day it was reached', () => {
    // level 5 of a ring: enough XP on that ring only
    const rows = [row(0, 'eau', 10), row(3, 'eau', 100000)]
    const ids = relicsOf(rows, day(9)).map((r) => [r.id, r.day])
    expect(ids).toContainEqual(['ring_eau_5', day(3)])
    expect(ids.map(([id]) => id)).not.toContain('ring_terre_5')
  })

  it('counts distinct sessions, not rows', () => {
    const rows: RelicRow[] = []
    for (let i = 0; i < 10; i += 1) {
      rows.push(row(i, 'terre', 20, 'workout', `s${i}`))
      rows.push(row(i, 'terre', 5, 'workout', `s${i}`)) // same session twice
    }
    const found = relicsOf(rows, day(20)).find((r) => r.id === 'sessions_10')
    expect(found?.day).toBe(day(9))
    expect(relicsOf(rows.slice(0, 18), day(20)).some((r) => r.id === 'sessions_10')).toBe(false)
  })

  it('earns the first battle on the day it was won', () => {
    const rows = [row(0, 'feu', 20), row(4, 'feu', 50, 'battle_won', 'b1')]
    expect(relicsOf(rows, day(6)).find((r) => r.id === 'battles_1')?.day).toBe(day(4))
  })

  it('earns a 7-day streak on its seventh day', () => {
    const rows = Array.from({ length: 8 }, (_, i) => row(i, 'terre', 20))
    expect(relicsOf(rows, day(7)).find((r) => r.id === 'streak_7')?.day).toBe(day(6))
    expect(relicsOf(rows.slice(0, 6), day(7)).some((r) => r.id === 'streak_7')).toBe(false)
  })

  it('keeps a relic from the mark when its data is gone, with the earliest day', () => {
    const rows = [row(8, 'terre', 10)]
    const out = relicsOf(rows, day(9), { battles_1: day(3), first_step: day(2) })
    expect(out.find((r) => r.id === 'battles_1')?.day).toBe(day(3))
    expect(out.find((r) => r.id === 'first_step')?.day).toBe(day(2))
  })

  it('lists relics in the order of the table', () => {
    const rows = [row(0, 'feu', 20), row(1, 'feu', 50, 'battle_won', 'b1')]
    const order = relicsOf(rows, day(3), { streak_7: day(2) }).map((r) => RELICS.findIndex((d) => d.id === r.id))
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('ignores a mark id that no longer exists', () => {
    expect(relicsOf([], day(1), { gone: day(0) })).toEqual([])
  })
})

describe('raiseRelicMark', () => {
  it('adds new relics, keeps the earliest day, and returns null when nothing changes', () => {
    const relics = relicsOf([row(2, 'terre', 10)], day(5))
    const raised = raiseRelicMark({}, relics)
    expect(raised).toEqual({ first_step: day(2) })
    expect(raiseRelicMark(raised!, relics)).toBeNull()
    expect(raiseRelicMark({ first_step: day(1) }, relics)).toBeNull()
    expect(raiseRelicMark({ first_step: day(4) }, relics)).toEqual({ first_step: day(2) })
  })
})

describe('health first', () => {
  it('names nothing about weight, kilos or calories', () => {
    const text = JSON.stringify([BUILDINGS, RELICS]).toLowerCase()
    for (const word of ['poids', 'kilo', 'kcal', 'calorie', 'maigr', 'régime']) expect(text).not.toContain(word)
  })
})

describe('capped rows and level marks', () => {
  it('counts a session or a battle whose XP was capped to 0', () => {
    const rows: RelicRow[] = [row(1, 'feu', 0, 'battle_won', 'b1')]
    for (let i = 0; i < 10; i += 1) rows.push(row(i, 'terre', i === 3 ? 0 : 20, 'workout', `s${i}`))
    const out = relicsOf(rows, day(20))
    expect(out.find((r) => r.id === 'battles_1')?.day).toBe(day(1))
    expect(out.find((r) => r.id === 'sessions_10')?.day).toBe(day(9))
  })

  it('never lowers a building below the highest level seen', () => {
    const low = { terre: 2, eau: 1, feu: 1, vent: 1, vide: 1 }
    const { shown, keep } = raiseLevelMark({ terre: 4, eau: 1 }, low)
    expect(shown.terre).toBe(4)
    expect(keep).toEqual(shown)
    expect(raiseLevelMark(shown, low).keep).toBeNull()
    expect(raiseLevelMark({}, low).shown).toEqual(low)
  })
})
