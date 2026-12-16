import { describe, expect, it } from 'vitest'
import {
  CHAPTER_GRACE_DAYS,
  CHAPTER_INSTRUCTION,
  CHAPTER_MAX_CHARS,
  REGIONS,
  adventureAsOf,
  asksMet,
  chapterDecision,
  chapterFactLines,
  chapterFacts,
  chapterHasMaterial,
  chapterPrompt,
  chapterTemplate,
  chapterText,
  chapterToWrite,
  chapterWeekDue,
  levelFirstDays,
  mapState,
  parseChapterAnswer,
  regionMissing,
  streakAtEndOfDay,
  streakState,
  numbersIn,
  streakWalk,
  validateChapter,
  withRegionLines,
  type ChapterBasis,
  type ChapterFacts,
  type LedgerRow,
} from '@nexus/types'

const basis = (over: Partial<ChapterBasis> = {}): ChapterBasis => ({
  weekStart: '2026-12-07',
  sessions: 3,
  lessons: 2,
  battleSteps: 1,
  battlesWon: 0,
  questGoals: 3,
  questReached: 2,
  streak: 6,
  restDays: 0,
  level: 6,
  regionId: 'plaine',
  newRegionIds: [],
  ...over,
})
const facts = (over: Partial<ChapterBasis> = {}): ChapterFacts => chapterFacts(basis(over))

describe('the map', () => {
  it('has about eight regions, mostly by level, never on volume, weight or calories', () => {
    expect(REGIONS.length).toBe(8)
    const levels = REGIONS.map((region) => region.asks.level)
    expect(levels).toEqual([...levels].sort((a, b) => a - b))
    for (const region of REGIONS) {
      expect(Object.keys(region.asks).every((key) => ['level', 'streak', 'battles'].includes(key))).toBe(true)
      expect(region.name && region.description).toBeTruthy()
    }
    expect(REGIONS.some((region) => region.asks.streak)).toBe(true)
    expect(REGIONS.some((region) => region.asks.battles)).toBe(true)
    expect(new Set(REGIONS.map((region) => region.id)).size).toBe(REGIONS.length)
  })

  it('unlocks by level, then streak, then battles won', () => {
    const lisiere = REGIONS.find((region) => region.id === 'lisiere')!
    expect(asksMet(lisiere.asks, { level: 5, bestStreak: 6, battlesWon: 0 })).toBe(false)
    expect(asksMet(lisiere.asks, { level: 5, bestStreak: 7, battlesWon: 0 })).toBe(true)
    expect(asksMet(lisiere.asks, { level: 4, bestStreak: 9, battlesWon: 0 })).toBe(false)
    const gue = REGIONS.find((region) => region.id === 'gue')!
    expect(asksMet(gue.asks, { level: 12, bestStreak: 0, battlesWon: 0 })).toBe(false)
    expect(asksMet(gue.asks, { level: 12, bestStreak: 0, battlesWon: 1 })).toBe(true)
  })

  it('finds the current region, the next one and what it asks', () => {
    const start = mapState({ level: 1, bestStreak: 0, battlesWon: 0 })
    expect(start.current.id).toBe('seuil')
    expect(start.next?.id).toBe('plaine')
    expect(start.missing).toEqual({ level: 2 })
    expect(start.locked).toHaveLength(REGIONS.length - 2)

    const mid = mapState({ level: 5, bestStreak: 3, battlesWon: 0 })
    expect(mid.current.id).toBe('plaine')
    expect(mid.next?.id).toBe('lisiere')
    expect(mid.missing).toEqual({ streak: 4 })

    // Sequential: a later region is not reached before the one before it.
    const skipped = mapState({ level: 12, bestStreak: 0, battlesWon: 1 })
    expect(skipped.current.id).toBe('plaine')

    const end = mapState({ level: 40, bestStreak: 60, battlesWon: 5 })
    expect(end.current.id).toBe('sommet')
    expect(end.next).toBeNull()
    expect(end.missing).toBeNull()
    expect(regionMissing({ level: 8, streak: 3, battles: 2 }, { level: 8, bestStreak: 3, battlesWon: 2 })).toEqual({})
  })
})

describe('the day a region was reached', () => {
  it('finds the first day of each level from the ledger', () => {
    const rows = [
      { day: '2026-11-02', amount: 400 },
      { day: '2026-11-01', amount: 20 },
      { day: '2026-11-05', amount: 1400 },
    ]
    const days = levelFirstDays(rows)
    expect(days.get(1)).toBe('2026-11-01')
    expect(days.get(2)).toBe('2026-11-02')
    expect(days.get(3)).toBe('2026-11-05')
    expect(days.has(4)).toBe(false)
  })

  it('walks the streak like streakState and records when a length was first reached', () => {
    const dayXp = new Map<string, number>()
    for (let n = 1; n <= 8; n += 1) dayXp.set(`2026-11-${String(n).padStart(2, '0')}`, 20)
    dayXp.set('2026-11-10', 20)
    dayXp.set('2026-11-11', 20)
    const input = { dayXp, today: '2026-11-11' }
    const walk = streakWalk(input, [3, 7, 9])
    expect(walk.best).toBe(8)
    expect(walk.reachedOn.get(3)).toBe('2026-11-03')
    expect(walk.reachedOn.get(7)).toBe('2026-11-07')
    expect(walk.reachedOn.has(9)).toBe(false)
    // The walk and streakState agree on the length of the running streak and on the day it was reached.
    expect(streakState({ ...input, today: '2026-11-07' }).current).toBe(7)
    expect(streakState({ ...input, today: '2026-11-06' }).current).toBe(6)
    expect(streakState(input).current).toBe(2)
    // A Repos day does not break it.
    const rested = streakWalk({ dayXp, restDays: ['2026-11-09'], today: '2026-11-11' }, [11])
    expect(rested.best).toBe(10)
  })

  it('derives the reached regions with their days, never before the previous one', () => {
    const gains: LedgerRow[] = [
      { day: '2026-10-01', amount: 500, source: 'workout' },
      { day: '2026-10-20', amount: 1500, source: 'workout' },
      { day: '2026-11-10', amount: 3000, source: 'battle_won', sourceId: 'b1' },
    ]
    const dayXp = new Map<string, number>()
    for (let n = 1; n <= 7; n += 1) dayXp.set(`2026-10-${String(n).padStart(2, '0')}`, 15)
    const adventure = adventureAsOf({ gains, streak: { dayXp, today: '2026-11-30' } }, '2026-11-30')
    expect(adventure.progress.battlesWon).toBe(1)
    expect(adventure.progress.bestStreak).toBe(7)
    expect(adventure.progress.level).toBe(4)
    const byId = Object.fromEntries(adventure.reachedDays.map((line) => [line.regionId, line.day]))
    expect(byId.seuil).toBe('2026-10-01')
    expect(byId.plaine).toBe('2026-10-20')
    // Level 5 is not there yet, so "lisiere" is not reached; nothing later is either.
    expect(byId.lisiere).toBeUndefined()
    expect(adventure.state.next?.id).toBe('lisiere')
    // As of an earlier day, fewer regions.
    const earlier = adventureAsOf({ gains, streak: { dayXp, today: '2026-11-30' } }, '2026-10-05')
    expect(earlier.reachedDays.map((line) => line.regionId)).toEqual(['seuil'])
  })

  it('a region asking a streak is reached on the day the streak got there', () => {
    const gains: LedgerRow[] = [{ day: '2026-10-01', amount: 10000, source: 'workout' }]
    const dayXp = new Map<string, number>()
    for (let n = 3; n <= 20; n += 1) dayXp.set(`2026-10-${String(n).padStart(2, '0')}`, 15)
    const adventure = adventureAsOf({ gains, streak: { dayXp, today: '2026-11-30' } }, '2026-11-30')
    const byId = Object.fromEntries(adventure.reachedDays.map((line) => [line.regionId, line.day]))
    expect(byId.lisiere).toBe('2026-10-09')
  })

  it('puts a region line in the gains list on the day it was reached', () => {
    const gains = [{ day: '2026-11-05' }, { day: '2026-11-03' }, { day: '2026-11-01' }]
    const items = withRegionLines(gains, [
      { regionId: 'plaine', day: '2026-11-03' },
      { regionId: 'seuil', day: '2026-10-01' },
    ])
    expect(items.map((item) => (item.kind === 'gain' ? item.gain.day : item.regionId))).toEqual([
      '2026-11-05',
      'plaine',
      '2026-11-03',
      '2026-11-01',
    ])
    // With no gain shown, every region reached is listed.
    expect(withRegionLines([], [{ regionId: 'seuil', day: '2026-10-01' }])).toHaveLength(1)
  })
})

describe('the chapter facts', () => {
  it('builds the facts from the real week and keeps counts sane', () => {
    const built = facts({ newRegionIds: ['plaine'], regionId: 'plaine' })
    expect(built).toMatchObject({
      weekStart: '2026-12-07',
      weekEnd: '2026-12-13',
      sessions: 3,
      lessons: 2,
      quest: 'partial',
      regionName: 'La Plaine des Premiers Pas',
      newRegionName: 'La Plaine des Premiers Pas',
      restWeek: false,
    })
    expect(facts({ questGoals: 0, questReached: 2 }).quest).toBe('none')
    expect(facts({ questGoals: 2, questReached: 2 }).quest).toBe('done')
    expect(facts({ questGoals: 2, questReached: 0 }).quest).toBe('missed')
    expect(facts({ questGoals: 2, questReached: 9 }).questReached).toBe(2)
    expect(facts({ sessions: -3, lessons: Number.NaN }).sessions).toBe(0)
    expect(facts({ restDays: 5 }).restWeek).toBe(true)
    expect(facts({ restDays: 2 }).restWeek).toBe(false)
    expect(facts({ regionId: 'nope' }).regionId).toBe('seuil')
  })

  it('says whether the week held anything', () => {
    expect(chapterHasMaterial(facts({ sessions: 0, lessons: 0, battleSteps: 0, questGoals: 0, questReached: 0 }))).toBe(false)
    expect(chapterHasMaterial(facts({ sessions: 0, lessons: 0, battleSteps: 0, questGoals: 0, restDays: 2 }))).toBe(true)
  })

  it('is due from Sunday 18:00, for the most recent week only', () => {
    expect(chapterWeekDue('2026-12-13', 18)).toBe('2026-12-07')
    expect(chapterWeekDue('2026-12-13', 17)).toBe('2026-11-30')
    expect(chapterWeekDue('2026-12-14', 8)).toBe('2026-12-07')
    expect(chapterWeekDue('2026-12-17', 12)).toBe('2026-12-07')
  })

  it('is idempotent per week: a week that already has a chapter is never written again', () => {
    expect(chapterToWrite('2026-12-14', 8, [])).toBe('2026-12-07')
    expect(chapterToWrite('2026-12-14', 8, ['2026-12-07'])).toBeNull()
    expect(chapterToWrite('2026-12-17', 22, ['2026-11-30', '2026-12-07'])).toBeNull()
    // Only the latest week is ever written: older ones are not caught up.
    expect(chapterToWrite('2026-12-14', 8, ['2026-12-07'])).toBeNull()
    expect(chapterToWrite('2026-12-20', 19, ['2026-12-07'])).toBe('2026-12-14')
  })
})

describe('the prompt', () => {
  it('carries the week facts only, with a strict instruction not to invent', () => {
    const built = facts({ newRegionIds: ['plaine'] })
    const { system, prompt } = chapterPrompt(built)
    expect(system).toBe(CHAPTER_INSTRUCTION)
    expect(system).toMatch(/N'utilise QUE les faits/)
    expect(system).toMatch(/N'invente rien/)
    expect(system).toMatch(/Ne félicite jamais une perte de poids/)
    expect(system).toMatch(/campement/)
    for (const line of chapterFactLines(built)) expect(prompt).toContain(`- ${line}`)
    expect(prompt).toContain('Séances faites : 3')
    expect(prompt).toContain('Niveau du voyageur : 6')
    // Nothing personal: no name, no e-mail, no body data.
    expect(prompt).not.toMatch(/@|kg|calori|poids|Mel\b/i)
    // The lines are exactly the facts: every number in the prompt (outside the week's dates) is a fact.
    const body = prompt.split('\n').filter((line) => line.startsWith('- ')).join(' ')
    const numbers = (body.match(/\d+/g) ?? []).map(Number)
    for (const n of numbers) expect([3, 2, 1, 0, 6, 3, 2].includes(n)).toBe(true)
  })

  it('tells a week of Repos as a camp', () => {
    const lines = chapterFactLines(facts({ restDays: 5, sessions: 0 }))
    expect(lines.join('\n')).toMatch(/campement/)
  })
})

describe('validateChapter', () => {
  const built = facts()
  const good = 'Le voyageur a franchi 3 séances dans La Plaine des Premiers Pas et lu 2 leçons. Niveau 6, la route continue.'

  it('accepts a text whose numbers are all in the facts', () => {
    expect(validateChapter(good, built)).toEqual({ ok: true, text: good })
    expect(parseChapterAnswer({ text: good }, built).ok).toBe(true)
  })

  it('refuses a number that is not in the facts, in digits or in words', () => {
    expect(validateChapter(good.replace('3 séances', '4 séances'), built)).toEqual({ ok: false, reason: 'number' })
    expect(validateChapter(good.replace('3 séances', 'sept séances'), built)).toEqual({ ok: false, reason: 'number' })
    expect(validateChapter(good.replace('2 leçons', 'deux leçons'), built).ok).toBe(true)
    expect(validateChapter(`${good} Il a marché 12,5 km.`, built)).toEqual({ ok: false, reason: 'number' })
  })

  it('refuses empty, too short, too long and unreadable answers', () => {
    expect(validateChapter('  ', built)).toEqual({ ok: false, reason: 'empty' })
    expect(validateChapter(undefined, built)).toEqual({ ok: false, reason: 'empty' })
    expect(validateChapter('Trop court.', built)).toEqual({ ok: false, reason: 'short' })
    expect(validateChapter('La route est calme. '.repeat(60), built)).toEqual({ ok: false, reason: 'long' })
    expect(parseChapterAnswer({ nope: 1 }, built)).toEqual({ ok: false, reason: 'empty' })
    expect(parseChapterAnswer('texte', built).ok).toBe(false)
  })

  it('refuses praise of weight loss, eating less or training through fatigue', () => {
    const base = 'Le voyageur avance calmement dans La Plaine des Premiers Pas, pas après pas, sans se presser.'
    for (const bad of [
      'a perdu du poids',
      'a mangé moins',
      'a fini malgré la fatigue',
      'brûle des calories',
      'suit un régime',
    ]) {
      expect(validateChapter(`${base} Il ${bad}.`, built)).toEqual({ ok: false, reason: 'health' })
    }
  })

  it('collapses whitespace', () => {
    const spaced = validateChapter(`  ${good.replace('. ', '.\n\n')}  `, built)
    expect(spaced).toEqual({ ok: true, text: good })
  })
})

describe('the template', () => {
  it('is deterministic, French, and always passes its own validation', () => {
    for (const over of [
      basis(),
      basis({ sessions: 0, lessons: 0, battleSteps: 0, questGoals: 0, questReached: 0, streak: 0 }),
      basis({ restDays: 6, sessions: 0, lessons: 0, questGoals: 0 }),
      basis({ battlesWon: 2, newRegionIds: ['lisiere'], regionId: 'lisiere', questGoals: 3, questReached: 3 }),
      basis({ questGoals: 2, questReached: 0, weekStart: '2025-11-03' }),
    ]) {
      const built = chapterFacts(over)
      const text = chapterTemplate(built)
      expect(chapterTemplate(built)).toBe(text)
      expect(validateChapter(text, built)).toEqual({ ok: true, text })
      expect(text.length).toBeLessThan(CHAPTER_MAX_CHARS)
    }
  })

  it('reads a Repos week as a camp, and a quiet week without reproach', () => {
    const camp = chapterTemplate(facts({ restDays: 6, sessions: 0, lessons: 0, battleSteps: 0, questGoals: 0 }))
    expect(camp).toMatch(/camp|campé/)
    expect(camp).not.toMatch(/retard|manqu|échou/i)
    const quiet = chapterTemplate(facts({ sessions: 0, lessons: 0, battleSteps: 0, questGoals: 0, streak: 0 }))
    expect(quiet).toMatch(/rien n’est perdu/)
  })

  it('mentions a new region and a won battle', () => {
    const text = chapterTemplate(facts({ newRegionIds: ['lisiere'], battlesWon: 1 }))
    expect(text).toContain('La Lisière')
    expect(text).toMatch(/1 duel gagné/)
  })

  it('stores the template when there is no valid answer, Gemini’s text when there is', () => {
    const built = facts()
    const template = chapterText(built, null)
    expect(template.origin).toBe('template')
    expect(chapterText(built, { ok: false, reason: 'number' })).toEqual(template)
    const text = 'Le voyageur a franchi 3 séances dans La Plaine des Premiers Pas. Niveau 6, la route continue.'
    expect(chapterText(built, validateChapter(text, built))).toEqual({ text, origin: 'gemini' })
  })
})

describe('when the chapter is written', () => {
  it('uses Gemini’s valid answer, the template at once for an invalid one, and waits when Gemini is unreachable', () => {
    expect(chapterDecision('answered', '2026-12-14', '2026-12-07')).toBe('gemini')
    expect(chapterDecision('invalid', '2026-12-14', '2026-12-07')).toBe('template')
    expect(chapterDecision('unavailable', '2026-12-13', '2026-12-07')).toBe('wait')
    expect(chapterDecision('unavailable', '2026-12-15', '2026-12-07')).toBe('wait')
    expect(CHAPTER_GRACE_DAYS).toBe(2)
    expect(chapterDecision('unavailable', '2026-12-16', '2026-12-07')).toBe('template')
  })
})

describe('review fixes', () => {
  const gue = () => facts({ regionId: 'gue', newRegionIds: ['gue'], battlesWon: 1, level: 12, streak: 3 })

  it('1: a region name is not a number, and the template passes for every region', () => {
    const built = gue()
    expect(built.regionName).toBe('Le Gué des Deux Rives')
    const text = `Le voyageur a franchi 3 séances au Gué des Deux Rives, lu 2 leçons et gagné 1 duel. Niveau 12.`
    expect(validateChapter(text, built)).toEqual({ ok: true, text })
    expect(validateChapter(text.replace('3 séances', '5 séances'), built)).toEqual({ ok: false, reason: 'number' })
    for (const region of REGIONS) {
      for (const over of [
        basis({ regionId: region.id, newRegionIds: [region.id] }),
        basis({ regionId: region.id, restDays: 5, sessions: 0, lessons: 0, battleSteps: 0, questGoals: 0 }),
        basis({ regionId: region.id, sessions: 0, lessons: 0, battleSteps: 0, battlesWon: 0, questGoals: 0, streak: 0 }),
        basis({ regionId: region.id, weekStart: '2026-12-14', battlesWon: 1 }),
        basis({ regionId: region.id, weekStart: '2026-12-21' }),
      ]) {
        const f = chapterFacts(over)
        const t = chapterTemplate(f)
        expect(validateChapter(t, f), `${region.id} ${f.weekStart}`).toEqual({ ok: true, text: t })
      }
    }
  })

  it('1: neuf is not nine, and compounds are one number', () => {
    expect(numbersIn('Une route neuve et un chapeau neuf')).toEqual([])
    expect(numbersIn('dix-sept jours')).toEqual([17])
    expect(numbersIn('vingt-et-un jours')).toEqual([21])
    expect(numbersIn('quatre-vingt-dix jours')).toEqual([90])
    expect(numbersIn('trois et deux')).toEqual([3, 2])
    expect(numbersIn('peut-être six')).toEqual([6])
    const built = facts({ streak: 17 })
    const text = 'Le voyageur tient une série de dix-sept jours, et la route reste calme et belle autour de lui.'
    expect(validateChapter(text, built).ok).toBe(true)
    expect(validateChapter(text.replace('dix-sept', 'dix-huit'), built)).toEqual({ ok: false, reason: 'number' })
  })

  it('2: refuses months, weekdays, percentages and a zero counter announced', () => {
    const base = 'Le voyageur avance calmement dans La Plaine des Premiers Pas, pas après pas, sans se presser.'
    const built = facts({ sessions: 0, lessons: 2, battleSteps: 0, battlesWon: 0, restDays: 0 })
    expect(validateChapter(base, built).ok).toBe(true)
    for (const bad of [
      'Le dimanche il a marché.',
      'En décembre tout a changé.',
      'Il a progressé de 3 % de plus.',
      'Il a progressé de trois pour cent.',
      'Il a fait une séance.',
      'Il a fait une seule séance.',
      'Il a gagné un premier duel.',
      'Il a franchi une étape.',
      'Zéro leçon lue... zéro séance.',
      'Il a pris un jour de repos.',
    ]) {
      expect(validateChapter(`${base} ${bad}`, built).ok, bad).toBe(false)
    }
    // With the counter at 1 the same words are fine.
    const one = facts({ sessions: 1, lessons: 2, battleSteps: 1, battlesWon: 1, restDays: 1 })
    expect(validateChapter(`${base} Il a fait une séance et gagné un duel.`, one).ok).toBe(true)
  })

  it('3: the health filter is wide, and does not catch jeune', () => {
    const base = 'Le voyageur avance calmement dans La Plaine des Premiers Pas, pas après pas, sans se presser.'
    for (const bad of [
      'Épuisé, il a continué.',
      'Une grande fatigue le suit.',
      'Il est à bout de forces.',
      'Il est affamé.',
      'La faim le guide.',
      'Il est plus mince.',
      'Il s’est affiné.',
      'Il marche le ventre creux.',
      'Il jeûne depuis hier.',
      'Il a décidé de jeûner.',
      'Il évite de manger.malgré tout',
      'Il saute un repas.',
    ]) {
      expect(validateChapter(`${base} ${bad}`, facts()).ok, bad).toBe(false)
    }
    expect(validateChapter(`${base} Le jeune voyageur sourit.`, facts()).ok).toBe(true)
  })

  it('4: an empty ledger has no region event, the first region stays current', () => {
    const adventure = adventureAsOf({ gains: [], streak: { dayXp: new Map(), today: '2026-12-09' } }, '2026-12-09')
    expect(adventure.reachedDays).toEqual([])
    expect(adventure.state.current.id).toBe('seuil')
    expect(adventure.progress).toEqual({ level: 1, bestStreak: 0, battlesWon: 0 })
    // Gains only after `until`: still none.
    const later = adventureAsOf(
      { gains: [{ day: '2026-12-20', amount: 50, source: 'workout' }], streak: { dayXp: new Map(), today: '2026-12-20' } },
      '2026-12-09',
    )
    expect(later.reachedDays).toEqual([])
    expect(withRegionLines([], adventure.reachedDays)).toEqual([])
    // A week with nothing is never written.
    expect(chapterHasMaterial(facts({ sessions: 0, lessons: 0, battleSteps: 0, battlesWon: 0, questGoals: 0, restDays: 0 }))).toBe(false)
  })

  it('5: the level only goes up — the highest ever reached, and a kept mark survives a deleted source', () => {
    const streak = { dayXp: new Map<string, number>(), today: '2026-12-09' }
    const gains: LedgerRow[] = [
      { day: '2026-10-01', amount: 150, source: 'workout' },
      { day: '2026-10-20', amount: 300, source: 'workout' },
    ]
    const before = adventureAsOf({ gains, streak }, '2026-12-09')
    expect(before.progress.level).toBe(Math.max(...levelFirstDays(gains).keys()))
    // The session is deleted: the high-water mark keeps the region and does not announce it again.
    const after = adventureAsOf({ gains: [gains[0]!], streak }, '2026-12-09', before.progress)
    expect(after.progress.level).toBe(before.progress.level)
    expect(after.state.reached.map((region) => region.id)).toEqual(before.state.reached.map((region) => region.id))
    expect(after.reachedDays.map((line) => line.regionId)).toEqual(['seuil'])
    // Without a mark, the region falls back with the ledger (derived only).
    expect(adventureAsOf({ gains: [gains[0]!], streak }, '2026-12-09').state.current.id).toBe('seuil')
  })

  it('6: the streak at the end of a week whose last day is empty reads as broken', () => {
    const dayXp = new Map<string, number>()
    for (const day of ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']) dayXp.set(day, 20)
    const input = { dayXp, today: '2026-12-14' }
    // Sunday 13 is empty: over, the streak is broken; while it is still Sunday, it keeps the grace.
    expect(streakAtEndOfDay(input, '2026-12-13', true)).toBe(0)
    expect(streakAtEndOfDay(input, '2026-12-13', false)).toBe(6)
    dayXp.set('2026-12-13', 20)
    expect(streakAtEndOfDay(input, '2026-12-13', true)).toBe(7)
    // A Repos Sunday is frozen, not broken.
    dayXp.delete('2026-12-13')
    expect(streakAtEndOfDay({ ...input, restDays: ['2026-12-13'] }, '2026-12-13', true)).toBe(6)
  })
})
