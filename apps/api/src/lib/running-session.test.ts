import { describe, expect, it } from 'vitest'
import {
  blockSetOrder,
  currentSetOf,
  entryBlocks,
  followingSetOf,
  isBlockDone,
  nextBlockLeft,
  resumeBlock,
  type RunningEntry,
} from '@nexus/types'

// 'x' = checked (the digit: when), '.' = to do — "x1 ." is one set done, one left.
function entry(id: string, sets: string, supersetId: string | null = null): RunningEntry {
  return {
    id,
    supersetId,
    sets: sets
      .split(' ')
      .filter(Boolean)
      .map((mark, index) => ({
        id: `${id}${index + 1}`,
        completedAt: mark === '.' ? null : `2026-12-08T10:0${mark.slice(1) || 0}:00.000Z`,
      })),
  }
}

const ids = (refs: Array<{ set: { id: string } }>) => refs.map((ref) => ref.set.id)

describe('entryBlocks', () => {
  it('groups the neighbours sharing a superset', () => {
    const blocks = entryBlocks([entry('a', '.'), entry('b', '.', 's'), entry('c', '.', 's'), entry('d', '.')])
    expect(blocks.map((block) => block.map((one) => one.id))).toEqual([['a'], ['b', 'c'], ['d']])
  })
})

describe('the set to do', () => {
  it('follows the rounds of a superset, even with unequal sets', () => {
    const block = [entry('a', '. . .', 's'), entry('b', '.', 's'), entry('c', '. .', 's')]
    expect(ids(blockSetOrder(block))).toEqual(['a1', 'b1', 'c1', 'a2', 'c2', 'a3'])
  })

  it('is the first unchecked one, and the following is the one after', () => {
    const block = [entry('a', 'x1 . .', 's'), entry('b', '. . .', 's')]
    expect(currentSetOf(block)?.set.id).toBe('b1')
    expect(followingSetOf(block)?.set.id).toBe('a2')
  })

  it('is none once everything is checked', () => {
    expect(currentSetOf([entry('a', 'x1 x2')])).toBeNull()
  })

  it('leaves an exercise without sets to do', () => {
    expect(isBlockDone([entry('a', '')])).toBe(false)
    expect(isBlockDone([entry('a', 'x1')])).toBe(true)
  })
})

describe('nextBlockLeft', () => {
  const blocks = [[entry('a', '.')], [entry('b', 'x1')], [entry('c', 'x2')]]

  it('comes back to one skipped earlier', () => {
    expect(nextBlockLeft(blocks, 2)).toBe(0)
  })

  it('is -1 when nothing else is left', () => {
    expect(nextBlockLeft(blocks, 0)).toBe(-1)
  })
})

describe('resumeBlock', () => {
  it('opens the first block left when nothing is checked', () => {
    expect(resumeBlock([[entry('a', '.')], [entry('b', '.')]])).toBe(0)
  })

  it('stays on the block of the last set checked', () => {
    expect(resumeBlock([[entry('a', '.')], [entry('b', 'x1 .')]])).toBe(1)
  })

  it('moves past it once finished', () => {
    expect(resumeBlock([[entry('a', '.')], [entry('b', 'x1')], [entry('c', '.')]])).toBe(2)
  })

  it('shows the last block of a finished list, nothing for an empty one', () => {
    expect(resumeBlock([[entry('a', 'x1')], [entry('b', 'x2')]])).toBe(1)
    expect(resumeBlock([])).toBe(-1)
  })
})

// Story 30.2
describe('a skipped section', () => {
  const warm = (id: string, sets: string): RunningEntry => ({ ...entry(id, sets), section: 'warmup' })
  const blocks = [[warm('w', '.')], [entry('a', '.')], [entry('b', '.')]]

  it('is not left to do', () => {
    expect(nextBlockLeft(blocks, 2, ['warmup'])).toBe(1)
    expect(nextBlockLeft(blocks, 2)).toBe(0)
    expect(nextBlockLeft([[warm('w', '.')], [entry('a', 'x')]], 1, ['warmup'])).toBe(-1)
  })

  it('is not where the screen opens, until taken back', () => {
    expect(resumeBlock(blocks, ['warmup'])).toBe(1)
    expect(resumeBlock(blocks)).toBe(0)
    // The last set checked was in it: on to what is left elsewhere.
    expect(resumeBlock([[warm('w', 'x1 .')], [entry('a', '.')]], ['warmup'])).toBe(1)
  })

  it('counts a block without a section as the main one', () => {
    expect(resumeBlock(blocks, ['main'])).toBe(0)
    expect(nextBlockLeft(blocks, 0, ['main'])).toBe(-1)
  })
})
