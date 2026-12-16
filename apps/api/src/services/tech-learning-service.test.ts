import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { effectiveFamiliarity, lessonStreak } from '@nexus/types'
import { TECH_CURRICULUM } from '../data/tech-curriculum.js'
import {
  checkedCode,
  codeExcerpts,
  excerptOf,
  familiarityProgress,
  codeFingerprint,
  lessonIsStale,
  NEXUS_TODAY_SINCE,
  nextProgress,
  readingMinutes,
} from './tech-learning-service.js'
import { composeServices, nexusToday } from '../lib/nexus-today.js'

const REPO = path.resolve(process.cwd(), '../..')

describe('the syllabus', () => {
  it('grounds every concept in files that exist, after its prerequisites', () => {
    const ids = TECH_CURRICULUM.map((concept) => concept.id)
    expect(new Set(ids).size).toBe(ids.length)
    TECH_CURRICULUM.forEach((concept, index) => {
      for (const spec of concept.files) {
        const [file, anchor] = spec.split('#') as [string, string | undefined]
        expect(existsSync(path.join(REPO, file)), `${concept.id}: ${file}`).toBe(true)
        // An anchor must be found, or the lesson would lose its passage.
        if (anchor) expect(readFileSync(path.join(REPO, file), 'utf-8').toLowerCase(), `${concept.id}: #${anchor}`).toContain(anchor.toLowerCase())
      }
      for (const id of concept.requires) {
        expect(ids.indexOf(id), `${concept.id} requires ${id}`).toBeGreaterThanOrEqual(0)
        expect(ids.indexOf(id), `${concept.id} requires ${id} (later)`).toBeLessThan(index)
      }
    })
  })

  it('reads the real code, trimmed, and only inside the repo', async () => {
    const excerpts = await codeExcerpts(TECH_CURRICULUM.find((concept) => concept.id === 'monorepo-pnpm')!, REPO)
    expect(excerpts).toContain('--- pnpm-workspace.yaml ---')
    expect(excerpts).toContain('packages')
    const escaping = { ...TECH_CURRICULUM[0]!, files: ['../../etc/passwd'] }
    expect(await codeExcerpts(escaping, REPO)).toBe('')
  })
})

describe('excerpts', () => {
  it('cuts a long document around its anchor', () => {
    const doc = `${'intro '.repeat(2_000)}## Mobile Local Database\nWatermelonDB because…${' more'.repeat(2_000)}`
    const excerpt = excerptOf(doc, 'mobile local database')
    expect(excerpt.startsWith('[…]')).toBe(true)
    expect(excerpt).toContain('## Mobile Local Database')
    expect(excerpt.length).toBeLessThan(6_100)
    expect(excerptOf('short', 'absent')).toBe('short')
  })
})

describe('spaced repetition', () => {
  it('validates, then acquires, and sends a miss back to learning', () => {
    expect(nextProgress('learning', true, '2026-09-27')).toEqual({ stage: 'validated', nextReviewAt: '2026-12-11' })
    expect(nextProgress('validated', true, '2026-12-11')).toEqual({ stage: 'acquired', nextReviewAt: '2027-12-11' })
    expect(nextProgress('acquired', true, '2027-12-11')).toEqual({ stage: 'acquired', nextReviewAt: '2028-12-10' })
    expect(nextProgress('validated', false, '2026-12-11')).toEqual({ stage: 'learning', nextReviewAt: null })
  })

  it('moves a concept by the evening tag: known is acquired, a little a week, not at all 3 days', () => {
    expect(familiarityProgress('known', '2026-09-30')).toEqual({ stage: 'acquired', nextReviewAt: '2027-09-30' })
    expect(familiarityProgress('some', '2026-09-30')).toEqual({ stage: 'learning', nextReviewAt: '2026-10-07' })
    expect(familiarityProgress('new', '2026-09-30')).toEqual({ stage: 'learning', nextReviewAt: '2026-10-03' })
  })

  it('counts the reading time at 200 words a minute', () => {
    expect(readingMinutes('word '.repeat(1_000))).toBe(5)
    expect(readingMinutes('short')).toBe(1)
  })
})

// Mel, 2026-10-05 — the code card: real lines keep their file, anything else
// reads as an example.
describe('the code card', () => {
  const excerpts = `--- apps/api/src/a.ts ---
export function add(a: number, b: number) {
    return a + b
}

--- apps/api/src/b.ts ---
const other = 1`
  const card = (file: string, codes: string[]) => ({
    file,
    language: 'TypeScript',
    steps: codes.map((code) => ({ code, en: 'What it does.', fr: 'Ce que ça fait.' })),
  })

  it('keeps the file when every line is in it, without the shared indentation', () => {
    expect(checkedCode(card('apps/api/src/a.ts', ['    return a + b']), excerpts)).toEqual({
      file: 'apps/api/src/a.ts',
      language: 'TypeScript',
      steps: [{ code: 'return a + b', en: 'What it does.', fr: 'Ce que ça fait.' }],
    })
    expect(checkedCode(card('apps/api/src/a.ts', ['    return a + b', '}']), excerpts)?.steps[0]!.code).toBe(
      '    return a + b',
    )
  })

  it('reads an invented line, another file or no file as an example', () => {
    expect(checkedCode(card('apps/api/src/a.ts', ['return a - b']), excerpts)?.file).toBeNull()
    expect(checkedCode(card('apps/api/src/b.ts', ['return a + b']), excerpts)?.file).toBeNull()
    expect(checkedCode(card('', ['const x = 1']), '')?.file).toBeNull()
  })

  it('drops a card it cannot use', () => {
    expect(checkedCode(undefined, excerpts)).toBeNull()
    expect(checkedCode(card('apps/api/src/a.ts', []), excerpts)).toBeNull()
    expect(checkedCode(card('', ['x\n'.repeat(31)]), '')).toBeNull()
  })
})

describe('the evening rules', () => {
  it('reads "known" as "some" when the QCM says otherwise', () => {
    expect(effectiveFamiliarity('known', { right: 1, total: 3 })).toBe('some')
    expect(effectiveFamiliarity('known', { right: 1, total: 2 })).toBe('some')
    expect(effectiveFamiliarity('known', { right: 2, total: 3 })).toBe('known')
    expect(effectiveFamiliarity('known', null)).toBe('known')
    expect(effectiveFamiliarity('new', { right: 0, total: 3 })).toBe('new')
  })

  it('counts evenings in a row with a lesson finished; today not done yet does not break it', () => {
    const lesson = (date: string, finished = true) => ({ date, familiarity: finished ? ('some' as const) : null })
    const days = [lesson('2026-10-02'), lesson('2026-10-03'), lesson('2026-10-03', false), lesson('2026-10-04')]
    expect(lessonStreak(days, '2026-10-04')).toBe(3)
    expect(lessonStreak([...days, lesson('2026-10-05', false)], '2026-10-05')).toBe(3)
    expect(lessonStreak([...days, lesson('2026-10-05')], '2026-10-05')).toBe(4)
    expect(lessonStreak(days, '2026-10-06')).toBe(0)
  })
})

// Mel, 2026-10-10 — « en adéquation avec l'app en temps réel ».
describe('NEXUS as it is today', () => {
  it('reads the apps, versions and services from the repo, and says the plans are history', async () => {
    const today = await nexusToday(REPO)
    expect(today).toContain('apps/api, apps/mobile (nothing else)')
    expect(today).not.toContain('apps/web')
    expect(today).toMatch(/expo ~?\d+/)
    expect(today).toContain('Docker services: postgres')
    expect(today).toContain('Planning documents')
  })

  it('lists only the top-level services of a compose file', () => {
    const yaml = 'version: "3"\nservices:\n  postgres:\n    image: x\n    environment:\n      A: 1\n  api:\n    build: .\nvolumes:\n  data:\n'
    expect(composeServices(yaml)).toEqual(['postgres', 'api'])
  })

  it('finds a lesson stale when written before today, or when the code it cites changed', async () => {
    const recent = new Date(NEXUS_TODAY_SINCE.getTime() + 60_000).toISOString()
    const base = { en: { title: 't', body: 'b' }, fr: { title: 't', body: 'b' }, topicId: 'nexus' }
    const old = new Date(NEXUS_TODAY_SINCE.getTime() - 60_000)
    const lesson = (content: object) => ({ conceptId: 'monorepo-pnpm', createdAt: old, content })
    // Written before NEXUS TODAY: stale.
    expect(await lessonIsStale(lesson(base), REPO)).toBe(true)
    // Its code card's lines still in the file (indentation aside): fresh.
    const real = readFileSync(path.join(REPO, 'pnpm-workspace.yaml'), 'utf-8').split('\n').filter((l) => l.trim())
    const card = (lines: string[]) => ({ file: 'pnpm-workspace.yaml', language: 'YAML', steps: [{ code: lines.join('\n'), en: 'e', fr: 'f' }] })
    expect(await lessonIsStale(lesson({ ...base, writtenAt: recent, code: card(real.slice(0, 2)) }), REPO)).toBe(false)
    // A cited line gone from the file: stale.
    expect(await lessonIsStale(lesson({ ...base, writtenAt: recent, code: card(['packages: gone']) }), REPO)).toBe(true)
    // No card: the code fingerprint decides.
    const concept = TECH_CURRICULUM.find((c) => c.id === 'monorepo-pnpm')!
    const hash = await codeFingerprint(concept, REPO)
    expect(await lessonIsStale(lesson({ ...base, writtenAt: recent, codeHash: hash }), REPO)).toBe(false)
    expect(await lessonIsStale(lesson({ ...base, writtenAt: recent, codeHash: 'other' }), REPO)).toBe(true)
    // A topic of the month isn't about NEXUS's code: never stale.
    expect(await lessonIsStale(lesson({ ...base, topicId: 'topic-x' }), REPO)).toBe(false)
  })
})
