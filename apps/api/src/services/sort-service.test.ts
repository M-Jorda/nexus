import { describe, expect, it, vi } from 'vitest'

vi.mock('./ai/llm-chat-service.js', () => ({ generateJson: vi.fn() }))

const { matchByName, normalizeName, parseSortResult, buildSortPrompt, hasControlChars } =
  await import('./sort-service.js')
const { parisDate } = await import('../lib/day-keys.js')

describe('parseSortResult', () => {
  it('drops malformed items but keeps the valid ones', () => {
    const result = parseSortResult({
      tasks: [
        { title: 'Envoyer le CV', dueDate: '2026-10-01', dueTime: '18:30' },
        { title: '' },
        'nope',
      ],
      personFacts: [{ person: 'Julie', fact: 'Part à Lyon en mars' }, { person: 'Sans fait' }],
      birthdays: [
        { person: 'Julie', birthday: '03-14' },
        { person: 'Léo', birthday: '14/03' },
      ],
      places: [{ name: 'Café Central', address: null, facts: ['Bon flat white', 42, ''] }],
      cards: [
        { kind: 'stumble', title: 'useEffect', body: 'Boucle', context: 'school' },
        { kind: 'autre', title: 'x', body: 'y' },
      ],
    })
    expect(result.tasks).toEqual([
      { title: 'Envoyer le CV', dueDate: '2026-10-01', dueTime: '18:30', battle: null },
    ])
    expect(result.personFacts).toEqual([{ person: 'Julie', fact: 'Part à Lyon en mars' }])
    expect(result.birthdays).toEqual([{ person: 'Julie', birthday: '03-14' }])
    expect(result.places).toEqual([{ name: 'Café Central', address: null, facts: ['Bon flat white'] }])
    expect(result.cards).toEqual([
      {
        kind: 'stumble',
        title: 'useEffect',
        body: 'Boucle',
        problem: null,
        fix: null,
        project: null,
        context: 'school',
        socle: null,
        source: null,
      },
    ])
  })

  it('degrades an impossible date to "no date" and drops a time without a date', () => {
    const { tasks } = parseSortResult({
      tasks: [
        { title: 'A', dueDate: '2026-02-30', dueTime: '09:00' },
        { title: 'B', dueDate: null, dueTime: '09:00' },
        { title: 'C', dueDate: '2026-10-02', dueTime: '25:00' },
      ],
    })
    expect(tasks).toEqual([
      { title: 'A', dueDate: null, dueTime: null, battle: null },
      { title: 'B', dueDate: null, dueTime: null, battle: null },
      { title: 'C', dueDate: '2026-10-02', dueTime: null, battle: null },
    ])
  })

  it('"avant X" (before: true) moves the due date to the day before X', () => {
    const { tasks } = parseSortResult({
      tasks: [
        { title: 'CV', dueDate: '2026-10-01', before: true },
        { title: 'Loyer', dueDate: '2026-10-01', before: true, dueTime: '10:00' },
        { title: 'Dentiste', dueDate: '2026-10-01', before: false },
        { title: 'Rien', dueDate: null, before: true },
      ],
    })
    expect(tasks.map((task) => task.dueDate)).toEqual([
      '2026-09-30',
      '2026-09-30',
      '2026-10-01',
      null,
    ])
    expect(tasks[1]?.dueTime).toBe('10:00')
  })

  it('"dans 5 min" (inMinutes) becomes a Paris date and time, rounded up to the minute', () => {
    // 21:57:40 UTC = 23:57:40 in Paris: +5 min → 00:02:40 → rounded up to
    // 00:03, and the day rolls over too.
    const createdAt = new Date('2026-09-25T21:57:40Z')
    const { tasks } = parseSortResult(
      {
        tasks: [
          { title: 'Sortir le linge', inMinutes: 5, dueDate: '2026-09-25', dueTime: '10:00' },
          { title: 'Appeler', inMinutes: 120 },
          { title: 'Bizarre', inMinutes: -3 },
        ],
      },
      createdAt,
    )
    expect(tasks).toEqual([
      { title: 'Sortir le linge', dueDate: '2026-09-26', dueTime: '00:03', battle: null },
      { title: 'Appeler', dueDate: '2026-09-26', dueTime: '01:58', battle: null },
      { title: 'Bizarre', dueDate: null, dueTime: null, battle: null },
    ])
  })

  it('caps each list and survives a non-object answer', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ title: `T${i}` }))
    expect(parseSortResult({ tasks: many }).tasks).toHaveLength(10)
    expect(parseSortResult('oops')).toEqual({
      tasks: [],
      events: [],
      personFacts: [],
      birthdays: [],
      places: [],
      cards: [],
      applications: [],
      recipes: [],
    })
  })
})

describe('projects (Mel, 2026-10-10 — Cap: several at once)', () => {
  it('keeps the name of the project a task serves; true from an older answer; blank is none', () => {
    const result = parseSortResult({
      tasks: [
        { title: 'A', dueDate: null, dueTime: null, battle: '  Finir le portfolio ' },
        { title: 'B', dueDate: null, dueTime: null, battle: true },
        { title: 'C', dueDate: null, dueTime: null, battle: '   ' },
      ],
    })
    expect(result.tasks.map((task) => task.battle)).toEqual(['Finir le portfolio', true, null])
  })

  it('lists every project under way in the prompt', () => {
    const prompt = buildSortPrompt('Note', new Date('2026-10-01T08:00:00Z'), [], ['Minishell', 'Permis'], 'Paul')
    expect(prompt).toContain('Projets en cours de Paul : « Minishell » ; « Permis »')
  })
})

describe('control characters (Mel, 2026-09-25: "Lieu o\\u0099 va Noah")', () => {
  it('detects them anywhere in the answer and strips them from the parsed items', () => {
    const raw = {
      places: [{ name: 'Conservatoire', facts: ['Lieu o\u0099 va Noah'] }],
      tasks: [{ title: 'Ok\u0007' }],
    }
    expect(hasControlChars(raw)).toBe(true)
    expect(hasControlChars({ tasks: [{ title: 'Là où il va, à côté' }] })).toBe(false)
    const result = parseSortResult(raw)
    expect(result.places[0]?.facts).toEqual(['Lieu o va Noah'])
    expect(result.tasks[0]?.title).toBe('Ok')
  })
})

describe('matchByName', () => {
  const people = [
    { id: '1', name: 'Julie Martin' },
    { id: '2', name: 'Noah' },
    { id: '3', name: 'Léa Dupont' },
    { id: '4', name: 'Léa Bernard' },
  ]

  it('matches ignoring accents, case and a leading @', () => {
    expect(normalizeName('  @Léa  DUPONT ')).toBe('lea dupont')
    expect(matchByName(people, 'lea dupont')?.id).toBe('3')
    expect(matchByName(people, '@noah')?.id).toBe('2')
  })

  it('matches a unique first name either way, never an ambiguous one', () => {
    expect(matchByName(people, 'Julie')?.id).toBe('1')
    expect(matchByName(people, 'Noah Rossi')?.id).toBe('2')
    expect(matchByName(people, 'Léa')).toBeNull()
    expect(matchByName(people, 'Julie Dupont')).toBeNull()
  })
})

describe('dates', () => {
  it('uses the Paris calendar day, not UTC', () => {
    // 23:30 UTC on 30 Sept is already 1 Oct in Paris (UTC+2).
    expect(parisDate(new Date('2026-09-30T23:30:00Z'))).toBe('2026-10-01')
    const prompt = buildSortPrompt('Note', new Date('2026-10-01T08:00:00Z'))
    expect(prompt).toContain('jeudi 1 octobre 2026 (2026-10-01), 10:00, heure de Paris')
    expect(prompt).not.toContain('Avant 5 h')
    expect(prompt).toContain("- jeudi 1 octobre (aujourd'hui) = 2026-10-01")
    expect(prompt).toContain('- vendredi 2 octobre (demain) = 2026-10-02')
    expect(prompt).toContain('- mercredi 14 octobre = 2026-10-14')
  })

  it('before 05:00 the day lived is still the evening’s (Mel, 2026-10-10)', () => {
    // 01:30 in Paris on 1 Oct: « demain » is the 1st, after the night.
    const prompt = buildSortPrompt('Note', new Date('2026-09-30T23:30:00Z'), [], null, 'Paul')
    expect(prompt).toContain('jeudi 1 octobre 2026 (2026-10-01), 01:30, heure de Paris')
    expect(prompt).toContain(
      "Avant 5 h, la journée de Paul n'est pas finie : « aujourd'hui » est encore le 2026-09-30",
    )
    expect(prompt).toContain("- mercredi 30 septembre (aujourd'hui) = 2026-09-30")
    expect(prompt).toContain('- jeudi 1 octobre (demain) = 2026-10-01')
  })
})

// Mel, 2026-10-12 — the shared sort (@nexus/types note-sort.ts) computes
// Paris time from the EU rule, without Intl (the phone's engine): the same
// day and time as Intl's, hour by hour over two years, both clock changes.
describe('Paris time without Intl', () => {
  it('matches Intl hour by hour, 2026–2027', async () => {
    const shared = await import('@nexus/types')
    const intl = await import('../lib/day-keys.js')
    for (let at = Date.parse('2026-01-01T00:30:00Z'); at < Date.parse('2028-01-01T00:00:00Z'); at += 3_600_000) {
      const date = new Date(at)
      expect(shared.parisDate(date)).toBe(intl.parisDate(date))
      expect(shared.parisTime(date)).toBe(intl.parisTime(date))
      expect(shared.livedParisDate(date)).toBe(intl.livedParisDate(date))
    }
  })
})
