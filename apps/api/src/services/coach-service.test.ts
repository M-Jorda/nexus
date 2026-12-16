import { describe, expect, it, vi } from 'vitest'

vi.mock('./ai/llm-chat-service.js', () => ({ generateJson: vi.fn() }))

const { mentionsBody } = await import('./coach-service.js')
const { mondayOf } = await import('../lib/day-keys.js')

describe('coach helpers', () => {
  it.each([
    ['Mal au genou après les squats', true],
    ['Je suis crevé ce soir', true],
    ['Grosse fringale à 16 h', true],
    ['Dormi 5 h, pas terrible', true],
    ['Réunion lundi avec Acme', false],
    ['Acheter du pain', false],
  ])('mentionsBody(%s) = %s', (text, expected) => {
    expect(mentionsBody(text)).toBe(expected)
  })

  it('mondayOf gives the week start', () => {
    expect(mondayOf('2026-09-27')).toBe('2026-09-21')
    expect(mondayOf('2026-09-21')).toBe('2026-09-21')
    expect(mondayOf('2026-10-01')).toBe('2026-09-28')
  })
})

describe('stepsAdjustment (Eau)', () => {
  const prisma = (stepsGoal: number | null) =>
    ({ user: { findUnique: async () => ({ personalInfo: { stepsGoal } }) } }) as never
  const week = (...steps: Array<number | null>) => steps.map((value) => ({ steps: value }))

  it('raises a goal well beaten, lowers one far off, leaves the rest', async () => {
    const { stepsAdjustment } = await import('./coach-service.js')
    expect(
      await stepsAdjustment(prisma(10_000), 'u', week(13_000, 12_500, 12_000, 13_500, null)),
    ).toEqual({
      stepsGoal: { from: 10_000, to: 12_000, average: 12_750 },
    })
    expect(await stepsAdjustment(prisma(10_000), 'u', week(4_000, 5_000, 4_500, 6_000))).toEqual({
      stepsGoal: { from: 10_000, to: 5_500, average: 4_875 },
    })
    expect(await stepsAdjustment(prisma(null), 'u', week(9_000, 10_500, 9_500, 11_000))).toBeNull()
    expect(await stepsAdjustment(prisma(10_000), 'u', week(20_000, 20_000, 20_000))).toBeNull()
  })
})
