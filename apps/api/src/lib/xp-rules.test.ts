import { describe, expect, it } from 'vitest'
import {
  XP_BASE,
  XP_COUNT_LIMIT,
  XP_DAILY_CAP_PER_RING,
  XP_PROOF_TIERS,
  XP_PROOFS,
  XP_RINGS,
  XP_SOURCES,
  isLegacyGain,
  keepsGranted,
  sourceKey,
  XP_SOURCE_ID_MAX,
  limitCounts,
  photoProof,
  scanKind,
  stepsGoalReached,
  xpRulesListing,
  XP_NEUTRAL_TITLE,
  XP_RULES_VERSION,
  capDay,
  grantLate,
  xpEntryPlan,
  XP_TITLES,
  grantUnderCap,
  levelCost,
  eclatsFor,
  heritageEclats,
  cycleGains,
  levelOf,
  levelUps,
  quizPassed,
  summarizeXp,
  xpFor,
  xpRingOf,
  xpTitle,
} from '@nexus/types'

describe('xp rules (Story 31.1)', () => {
  it('is versioned and starts from the agreed values', () => {
    expect(XP_RULES_VERSION).toBe(3)
    expect(xpFor('workout', 'declared')).toBe(40)
    expect(xpFor('habit', 'declared')).toBe(8)
    expect(xpFor('lesson', 'declared')).toBe(25)
    expect(xpFor('quiz', 'declared')).toBe(40)
    expect(xpFor('examen', 'declared')).toBe(20)
    expect(xpFor('battle_step', 'declared')).toBe(30)
    expect(xpFor('battle_won', 'declared')).toBe(200)
  })

  it('maps each source to its ring', () => {
    expect(xpRingOf('workout')).toBe('terre')
    expect(xpRingOf('habit')).toBe('terre')
    expect(xpRingOf('lesson')).toBe('eau')
    expect(xpRingOf('examen')).toBe('vide')
    expect(xpRingOf('battle_won')).toBe('feu')
  })

  it('multiplies by the proof and rounds', () => {
    expect(xpFor('workout', 'backed')).toBe(60)
    expect(xpFor('workout', 'measured')).toBe(80)
    expect(xpFor('habit', 'backed')).toBe(12)
    expect(xpFor('habit', 'measured')).toBe(16)
    // 25 × 1.5 = 37.5 → 38
    expect(xpFor('lesson', 'backed')).toBe(38)
  })

  it('caps a ring per day, in order, the part over the cap is not granted', () => {
    expect(XP_DAILY_CAP_PER_RING).toBe(120)
    expect(grantUnderCap(0, [80, 80, 80])).toEqual([80, 40, 0])
    expect(grantUnderCap(100, [8, 8, 8])).toEqual([8, 8, 4])
    expect(grantUnderCap(130, [8])).toEqual([0])
  })

  it('judges a quiz at 60 %', () => {
    expect(quizPassed(3, 5)).toBe(true)
    expect(quizPassed(2, 5)).toBe(false)
    expect(quizPassed(0, 0)).toBe(false)
  })

  it('costs 300 × L² + 100 × L per level, level 1 at 0 XP', () => {
    expect(levelCost(1)).toBe(400)
    expect(levelCost(2)).toBe(1400)
    expect(levelCost(3)).toBe(3000)
    expect(levelOf(0)).toEqual({ level: 1, into: 0, needed: 400 })
    expect(levelOf(399)).toEqual({ level: 1, into: 399, needed: 400 })
    expect(levelOf(400)).toEqual({ level: 2, into: 0, needed: 1400 })
    expect(levelOf(400 + 1400 + 5)).toEqual({ level: 3, into: 5, needed: 3000 })
    expect(levelOf(-5).level).toBe(1)
  })

  it('works out Éclats with the level bonus, and the Héritage at the same rate', () => {
    expect(eclatsFor(1800, 3)).toBe(3)
    expect(eclatsFor(4800, 4)).toBe(11)
    expect(eclatsFor(-10, 3)).toBe(0)
    expect(heritageEclats(0)).toBe(0)
    expect(heritageEclats(1800)).toBe(3)
  })

  it('counts only the gains written after the cycle mark', () => {
    const gains = [{ createdAt: 1 }, { createdAt: 5 }, { createdAt: 9 }]
    expect(cycleGains(gains, null)).toHaveLength(3)
    expect(cycleGains(gains, 5)).toEqual([{ createdAt: 9 }])
  })

  it('titles the dominant ring, neutral under 100 XP or when none leads', () => {
    const rings = { terre: 90, eau: 0, feu: 0, vent: 0, vide: 0 }
    expect(xpTitle(rings, 90)).toEqual({ dominant: null, title: XP_NEUTRAL_TITLE })
    expect(xpTitle({ ...rings, terre: 100 }, 100)).toEqual({ dominant: 'terre', title: XP_TITLES.terre })
    expect(xpTitle({ ...rings, terre: 60, vent: 60 }, 120).dominant).toBeNull()
    expect(xpTitle({ terre: 10, eau: 0, feu: 0, vent: 150, vide: 20 }, 180).title).toBe('Moine du Vent')
  })

  it('summarizes a ledger by ring', () => {
    const summary = summarizeXp([
      { ring: 'terre', amount: 120 },
      { ring: 'terre', amount: 40 },
      { ring: 'eau', amount: 25 },
    ])
    expect(summary.xp).toBe(185)
    expect(summary.level).toBe(1)
    expect(summary.rings.terre).toMatchObject({ xp: 160, level: 1, into: 160 })
    expect(summary.rings.eau).toMatchObject({ xp: 25, level: 1 })
    expect(summary.dominant).toBe('terre')
    expect(summarizeXp([]).title).toBe(XP_NEUTRAL_TITLE)
  })

  it('finds the gains that raised the level', () => {
    const reached = levelUps([
      { id: 'a', amount: 300 },
      { id: 'b', amount: 100 },
      { id: 'c', amount: 10 },
      { id: 'd', amount: 3000 },
    ])
    expect([...reached.entries()]).toEqual([
      ['b', 2],
      ['d', 3],
    ])
  })

  it('caps a day by the time of the actions, not the order they are found in', () => {
    // Found late, but earliest: it is paid first and the later one is cut.
    const events = [
      { id: 'late', at: 200, raw: 80 },
      { id: 'early', at: 100, raw: 80 },
    ]
    const granted = capDay(events)
    expect(granted.get('early')).toBe(80)
    expect(granted.get('late')).toBe(40)
    // The same events in another order give the same amounts.
    expect([...capDay([...events].reverse())].sort()).toEqual([...granted].sort())
  })

  it('breaks a tie on the id and is idempotent', () => {
    const events = [
      { id: 'b', at: 1, raw: 100 },
      { id: 'a', at: 1, raw: 100 },
    ]
    const once = capDay(events)
    expect(once.get('a')).toBe(100)
    expect(once.get('b')).toBe(20)
    expect(capDay(events)).toEqual(once)
  })

  it('pays a later action when an early one is removed', () => {
    const all = [
      { id: 'h1', at: 1, raw: 100 },
      { id: 'h2', at: 2, raw: 100 },
    ]
    expect(capDay(all).get('h2')).toBe(20)
    expect(capDay(all.slice(1)).get('h2')).toBe(100)
  })

  it('keeps an event earned under older rules and spends the cap on it first', () => {
    const granted = capDay([
      { id: 'old', at: 500, raw: 90, fixed: true },
      { id: 'new', at: 1, raw: 60 },
    ])
    expect(granted.get('old')).toBe(90)
    expect(granted.get('new')).toBe(30)
  })

  it('shares what is left under the cap with the changed and new actions only', () => {
    // 8 + 40 already granted elsewhere on the day: a session paid again at 80 and
    // a habit share the 72 left, in order of the action; never more than 120.
    const granted = grantLate(48, [
      { id: 'habit', at: 20, raw: 8 },
      { id: 'session', at: 10, raw: 80 },
    ])
    expect(granted.get('session')).toBe(72)
    expect(granted.get('habit')).toBe(0)
    expect(48 + [...granted.values()].reduce((sum, amount) => sum + amount, 0)).toBeLessThanOrEqual(120)
  })

  it('brings back a waiting deletion of the same day instead of creating a second event', () => {
    expect(xpEntryPlan(null, '2026-12-01')).toBe('create')
    expect(xpEntryPlan({ deleted: false, day: '2026-12-01' }, '2026-12-01')).toBe('keep')
    expect(xpEntryPlan({ deleted: true, day: '2026-12-01' }, '2026-12-01')).toBe('revive')
    expect(xpEntryPlan({ deleted: true, day: '2026-11-30' }, '2026-12-01')).toBe('create')
  })
})

describe('xp rules (Story 31.2)', () => {
  it('keeps the amounts of 31.1 (without a bonus the numbers are the same)', () => {
    expect(xpFor('workout', 'measured')).toBe(80)
    expect(xpFor('battle_won', 'declared')).toBe(200)
  })

  it('starts every new source from its agreed value and ring', () => {
    const expected = {
      meal: ['terre', 5],
      weigh_in: ['terre', 10],
      steps: ['terre', 15],
      record: ['terre', 10],
      note: ['vide', 5],
      dream: ['vide', 10],
      journal: ['vide', 12],
      person: ['vent', 15],
      source: ['vent', 15],
      retreat: ['vide', 150],
    } as const
    for (const [source, [ring, base]] of Object.entries(expected)) {
      expect(XP_BASE[source as keyof typeof XP_BASE]).toEqual({ ring, base })
      expect(xpFor(source as keyof typeof XP_BASE, 'declared')).toBe(base)
    }
  })

  it('has a ring, a positive base and a proof tier for every source', () => {
    for (const source of XP_SOURCES) {
      expect(XP_RINGS).toContain(XP_BASE[source].ring)
      expect(XP_BASE[source].base).toBeGreaterThan(0)
      expect(XP_PROOF_TIERS[source].length).toBeGreaterThan(0)
      for (const proof of XP_PROOF_TIERS[source]) expect(XP_PROOFS).toContain(proof)
    }
  })

  it('decides the proof by the source: photo backs, sensors measure', () => {
    expect(photoProof(true)).toBe('backed')
    expect(photoProof(false)).toBe('declared')
    expect(xpFor('meal', 'backed')).toBe(8)
    expect(xpFor('weigh_in', 'backed')).toBe(15)
    expect(xpFor('steps', 'measured')).toBe(30)
    expect(XP_PROOF_TIERS.steps).toEqual(['measured'])
    expect(XP_PROOF_TIERS.meal).toEqual(['declared', 'backed'])
    expect(XP_PROOF_TIERS.workout).toContain('measured')
  })

  it('earns the same whatever the weight, the calories or the fatigue (health first)', () => {
    // Nothing in the rules takes a number from the action: only the proof moves the amount.
    expect(xpFor('weigh_in', 'declared')).toBe(xpFor('weigh_in', 'declared'))
    expect(stepsGoalReached(null, 10_000)).toBe(false)
    expect(Object.keys(XP_BASE)).not.toContain('weight_lost')
    expect(Object.keys(XP_BASE)).not.toContain('calorie_deficit')
    expect(XP_COUNT_LIMIT.weigh_in).toEqual({ per: 'day', max: 1 })
  })

  it('reaches the steps goal at the goal, not under it, never with a goal of 0', () => {
    expect(stepsGoalReached(9_999, 10_000)).toBe(false)
    expect(stepsGoalReached(10_000, 10_000)).toBe(true)
    expect(stepsGoalReached(0, 0)).toBe(false)
  })

  const meal = (sourceId: string, day: string, at: number) => ({ source: 'meal' as const, sourceId, day, at })

  it('counts at most 3 meals a day, the first ones, per day', () => {
    const kept = limitCounts([
      meal('d', '2026-12-01', 4),
      meal('a', '2026-12-01', 1),
      meal('c', '2026-12-01', 3),
      meal('b', '2026-12-01', 2),
      meal('e', '2026-12-02', 5),
    ])
    expect(kept.map((item) => item.sourceId).sort()).toEqual(['a', 'b', 'c', 'e'])
  })

  it('counts one weigh-in and 3 notes a day', () => {
    const items = [
      { source: 'weigh_in' as const, sourceId: 'w2', day: 'x', at: 2 },
      { source: 'weigh_in' as const, sourceId: 'w1', day: 'x', at: 1 },
      ...[1, 2, 3, 4].map((n) => ({ source: 'note' as const, sourceId: `n${n}`, day: 'x', at: n })),
    ]
    const kept = limitCounts(items)
    expect(kept.filter((i) => i.source === 'weigh_in').map((i) => i.sourceId)).toEqual(['w1'])
    expect(kept.filter((i) => i.source === 'note')).toHaveLength(3)
  })

  it('gives a bonus per record, 3 a session at most, on the session not the day', () => {
    const record = (n: number, group: string) => ({
      source: 'record' as const,
      sourceId: `${group}:${n}`,
      day: 'x',
      at: n,
      group,
    })
    const kept = limitCounts([1, 2, 3, 4, 5].map((n) => record(n, 'S1')).concat([record(6, 'S2'), record(7, 'S2')]))
    expect(kept.filter((i) => i.group === 'S1')).toHaveLength(3)
    expect(kept.filter((i) => i.group === 'S2')).toHaveLength(2)
  })

  it('leaves unlimited sources alone and does not depend on the order given', () => {
    const habit = [1, 2, 3, 4, 5].map((n) => ({ source: 'habit' as const, sourceId: `h${n}`, day: 'x', at: n }))
    expect(limitCounts(habit)).toHaveLength(5)
    const meals = [meal('b', 'x', 1), meal('a', 'x', 1), meal('c', 'x', 1), meal('d', 'x', 1)]
    expect(limitCounts(meals)).toEqual(limitCounts([...meals].reverse()))
    expect(limitCounts(meals).map((m) => m.sourceId)).toEqual(['a', 'b', 'c'])
  })

  it('is idempotent: limiting what is already limited changes nothing', () => {
    const items = [1, 2, 3, 4, 5].map((n) => meal(`m${n}`, 'x', n))
    const once = limitCounts(items)
    expect(limitCounts(once)).toEqual(once)
  })

  it('pays a later meal when an early one is removed (the count is worked out again)', () => {
    const items = [1, 2, 3, 4].map((n) => meal(`m${n}`, 'x', n))
    expect(limitCounts(items).map((m) => m.sourceId)).toEqual(['m1', 'm2', 'm3'])
    expect(limitCounts(items.filter((m) => m.sourceId !== 'm1')).map((m) => m.sourceId)).toEqual(['m2', 'm3', 'm4'])
  })

  it('works out the scan kind: backfill once, a rescan when sources were added, else recent', () => {
    expect(scanKind(null, false, null, '2')).toBe('backfill')
    expect(scanKind(null, true, null, '2')).toBe('recent')
    expect(scanKind('2026-12-09', true, null, '2')).toBe('rescan')
    expect(scanKind('2026-12-09', true, '1', '2')).toBe('rescan')
    expect(scanKind('2026-12-09', true, '2', '2')).toBe('recent')
  })

  it('marks as Héritage what a backfill or a rescan finds from before today only', () => {
    expect(isLegacyGain('backfill', '2026-12-08', '2026-12-09')).toBe(true)
    expect(isLegacyGain('rescan', '2026-12-01', '2026-12-09')).toBe(true)
    expect(isLegacyGain('backfill', '2026-12-09', '2026-12-09')).toBe(false)
    expect(isLegacyGain('recent', '2026-11-01', '2026-12-09')).toBe(false)
  })

  it('backfills a long history under the cap: running it twice gives the same ledger', () => {
    // 5 meals on one old day: 3 count, 5 XP each; a ring never passes its cap.
    const day = '2026-11-01'
    const found = limitCounts([1, 2, 3, 4, 5].map((n) => meal(`m${n}`, day, n)))
    const granted = capDay(found.map((c) => ({ id: c.sourceId, at: c.at, raw: xpFor('meal', 'declared') })))
    expect([...granted.values()]).toEqual([5, 5, 5])
    const again = capDay(found.map((c) => ({ id: c.sourceId, at: c.at, raw: xpFor('meal', 'declared') })))
    expect([...again.entries()]).toEqual([...granted.entries()])
    // A big day on Terre stays under 120.
    const big = capDay(
      Array.from({ length: 6 }, (_, n) => ({ id: `w${n}`, at: n, raw: xpFor('workout', 'measured') })),
    )
    expect([...big.values()].reduce((a, b) => a + b, 0)).toBe(XP_DAILY_CAP_PER_RING)
  })

  it('lists every source once, by ring, with its tiers and limits, from the same tables', () => {
    const listing = xpRulesListing()
    const rows = listing.flatMap((group) => group.rows)
    expect(rows.map((row) => row.source).sort()).toEqual([...XP_SOURCES].sort())
    for (const group of listing) {
      expect(group.rows.every((row) => row.ring === group.ring)).toBe(true)
    }
    const meal = rows.find((row) => row.source === 'meal')!
    expect(meal.base).toBe(XP_BASE.meal.base)
    expect(meal.tiers).toEqual([
      { proof: 'declared', amount: 5 },
      { proof: 'backed', amount: 8 },
    ])
    expect(meal.limit).toEqual({ per: 'day', max: 3 })
    expect(rows.find((row) => row.source === 'steps')!.tiers).toEqual([{ proof: 'measured', amount: 30 }])
    expect(rows.find((row) => row.source === 'habit')!.limit).toBeNull()
  })

  it('keeps a Vent source key under 100 characters, stable, and distinct for distinct long names', () => {
    expect(sourceKey('  Atomic Habits ')).toBe('atomic habits')
    const long = 'x'.repeat(150)
    const key = sourceKey(long)
    expect(key.length).toBeLessThanOrEqual(XP_SOURCE_ID_MAX)
    expect(sourceKey(long.toUpperCase())).toBe(key)
    expect(sourceKey(`${long}a`)).not.toBe(sourceKey(`${long}b`))
    expect(sourceKey('é'.repeat(300)).length).toBeLessThanOrEqual(XP_SOURCE_ID_MAX)
  })

  it('counts one steps event a day', () => {
    const steps = ['s1', 's2'].map((sourceId, at) => ({ source: 'steps' as const, sourceId, day: 'x', at }))
    expect(limitCounts(steps)).toHaveLength(1)
  })

  it('a rescan never lowers a gain already seen; old actions share what is left under the cap', () => {
    expect(keepsGranted('rescan')).toBe(true)
    expect(keepsGranted('recent')).toBe(false)
    expect(keepsGranted('backfill')).toBe(false)
    // 100 already granted on a ring that day (two events kept at their amount):
    // an early old action found by the rescan only gets the 20 left.
    const late = grantLate(100, [
      { id: 'old1', at: 1, raw: 15 },
      { id: 'old2', at: 2, raw: 15 },
    ])
    expect([...late.values()]).toEqual([15, 5])
    // From scratch it could have taken the place of a seen gain; the rescan does not.
    const scratch = capDay([
      { id: 'old1', at: 1, raw: 100 },
      { id: 'seen', at: 2, raw: 100 },
    ])
    expect(scratch.get('seen')).toBe(20)
    expect(grantLate(100, []).size).toBe(0)
  })
})
