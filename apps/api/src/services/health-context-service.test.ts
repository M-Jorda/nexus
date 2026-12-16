import { describe, expect, it } from 'vitest'
import { formatHealthContext, type HealthData } from './health-context-service.js'

const d = (iso: string): Date => new Date(`${iso}T00:00:00Z`)

const empty: HealthData = { targets: null, meals: [], weighIns: [], workouts: [], activity: [] }

describe('formatHealthContext', () => {
  it('AC6: returns an empty string when there is no health data at all', () => {
    expect(formatHealthContext(empty)).toBe('')
  })

  it('AC6: sums meals per day, lists weigh-ins, workouts with completed sets, and watch data', () => {
    const text = formatHealthContext({
      targets: { calories: 2000, protein: 150, carbs: 200, fat: 60 },
      meals: [
        { date: d('2026-09-24'), calories: 500.4, protein: 30, carbs: 50, fat: 10 },
        { date: d('2026-09-23'), calories: 700, protein: 40, carbs: 60, fat: 20 },
        { date: d('2026-09-24'), calories: 800, protein: 50, carbs: 70, fat: 25 },
      ],
      weighIns: [{ date: d('2026-09-20'), weightKg: 82.36 }],
      workouts: [
        {
          date: d('2026-09-22'),
          name: 'Haut du corps',
          perceivedEffort: 7,
          exercises: [
            { name: 'Tractions', completedSets: 3 },
            { name: 'Dips', completedSets: 0 },
          ],
        },
      ],
      activity: [
        { date: d('2026-09-24'), steps: 9000, sleepMinutes: 425, activeKcal: 410.6 },
        { date: d('2026-09-23'), steps: null, sleepMinutes: null, activeKcal: 200 },
      ],
    })

    expect(text).toContain('Objectifs quotidiens : 2000 kcal')
    // Days sorted, same-day entries summed.
    expect(text).toContain(
      '- 2026-09-23 : 700 kcal, P 40 g, G 60 g, L 20 g\n- 2026-09-24 : 1300 kcal, P 80 g, G 120 g, L 35 g',
    )
    expect(text).toContain('- 2026-09-20 : 82.4 kg')
    // Only exercises with a completed set are listed.
    expect(text).toContain('- 2026-09-22 : Haut du corps, effort 7/10 — Tractions ×3')
    expect(text).not.toContain('Dips')
    expect(text).toContain('- 2026-09-24 : 9000 pas, sommeil 7h05, 411 kcal actives')
    // A day with only active kcal (no steps, no sleep) is not worth a line.
    expect(text).not.toContain('- 2026-09-23 : 200 kcal actives')
  })
})
