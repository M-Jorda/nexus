import { describe, expect, it } from 'vitest'
import { coachCandidates, equipmentCompatible, preferProposals } from '@nexus/types'

describe('equipmentCompatible', () => {
  it('keeps everything when no equipment is declared', () => {
    expect(equipmentCompatible({ equipment: 'barbell' }, [])).toBe(true)
    expect(equipmentCompatible({ equipment: 'barbell' }, null)).toBe(true)
  })
  it('refuses an exercise needing equipment Mel does not have', () => {
    expect(equipmentCompatible({ equipment: 'barbell' }, ['dumbbells'])).toBe(false)
    expect(equipmentCompatible({ equipment: 'dumbbell' }, ['dumbbells'])).toBe(true)
  })
  it('keeps bodyweight, other and unknown equipment', () => {
    expect(equipmentCompatible({ equipment: 'bodyweight' }, ['dumbbells'])).toBe(true)
    expect(equipmentCompatible({ equipment: 'other' }, ['dumbbells'])).toBe(true)
    expect(equipmentCompatible(null, ['dumbbells'])).toBe(true)
  })
})

describe('coachCandidates', () => {
  it('puts favourites first, stable, and drops incompatible ones', () => {
    const list = [
      { name: 'A' },
      { name: 'B', settings: { favourite: true } },
      { name: 'C', settings: { equipment: 'cable' as const, favourite: true } },
      { name: 'D', settings: { favourite: true } },
    ]
    expect(coachCandidates(list, ['dumbbells']).map((e) => e.name)).toEqual(['B', 'D', 'A'])
  })
})

describe('preferProposals', () => {
  it('moves favourites up and drops incompatible known exercises; new ones stay', () => {
    const exercises = [
      { id: '1', settings: { favourite: true } },
      { id: '2', settings: { equipment: 'machine' as const } },
    ]
    const proposals = [{ exerciseId: null }, { exerciseId: '2' }, { exerciseId: '1' }]
    expect(preferProposals(proposals, exercises, ['bands'])).toEqual([{ exerciseId: '1' }, { exerciseId: null }])
  })
})
