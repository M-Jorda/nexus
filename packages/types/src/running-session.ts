// Story 30.1 — the running session screen: which set is to do now, and where
// to go once an exercise or superset is finished. Pure: used by the phone,
// tested from the API.

import { sectionIdOf } from './session-sections'

export interface RunningSet {
  id: string
  completedAt: unknown
}

export interface RunningEntry<S extends RunningSet = RunningSet> {
  id: string
  supersetId?: string | null
  section?: string | null
  sets: S[]
}

// The session's entries as blocks: a superset (entries next to each other
// sharing a supersetId) or a lone exercise.
export function entryBlocks<E extends RunningEntry>(entries: readonly E[]): E[][] {
  const result: E[][] = []
  for (const entry of entries) {
    const last = result[result.length - 1]
    if (last && entry.supersetId && last[0]!.supersetId === entry.supersetId) last.push(entry)
    else result.push([entry])
  }
  return result
}

// An exercise without any set is still to do.
export function isBlockDone(block: readonly RunningEntry[]): boolean {
  return block.every((entry) => entry.sets.length > 0 && entry.sets.every((set) => set.completedAt !== null))
}

// Story 30.2 — a block of a section passed over (its ids in `skipped`).
export function isBlockSkipped(block: readonly RunningEntry[], skipped: readonly string[]): boolean {
  return block.length > 0 && skipped.includes(sectionIdOf(block[0]!))
}

export interface SetRef<E extends RunningEntry> {
  entry: E
  set: E['sets'][number]
  // The set's place in its exercise: its round in a superset.
  index: number
}

// The block's sets in the order they are done: round by round, each round in
// the exercises' order (a lone exercise: its sets).
export function blockSetOrder<E extends RunningEntry>(block: readonly E[]): SetRef<E>[] {
  const rounds = Math.max(0, ...block.map((entry) => entry.sets.length))
  const order: SetRef<E>[] = []
  for (let index = 0; index < rounds; index += 1) {
    for (const entry of block) {
      const set = entry.sets[index]
      if (set) order.push({ entry, set, index })
    }
  }
  return order
}

// The set to do now, or null once all are checked.
export function currentSetOf<E extends RunningEntry>(block: readonly E[]): SetRef<E> | null {
  return blockSetOrder(block).find((ref) => ref.set.completedAt === null) ?? null
}

// The set to do after the current one, in the same block.
export function followingSetOf<E extends RunningEntry>(block: readonly E[]): SetRef<E> | null {
  return blockSetOrder(block).filter((ref) => ref.set.completedAt === null)[1] ?? null
}

const isLeft = (block: readonly RunningEntry[], skipped: readonly string[]) =>
  !isBlockDone(block) && !isBlockSkipped(block, skipped)

// The next block left to do after `index`, then from the start (one passed
// over earlier). A skipped section's blocks are not left to do. -1 when
// nothing else is left.
export function nextBlockLeft(
  blocks: readonly (readonly RunningEntry[])[],
  index: number,
  skipped: readonly string[] = [],
): number {
  for (let step = 1; step < blocks.length; step += 1) {
    const candidate = (index + step) % blocks.length
    if (isLeft(blocks[candidate]!, skipped)) return candidate
  }
  return -1
}

// Where the screen opens: the block of the last set checked if it isn't
// finished, else the next one left after it; with nothing checked, the first
// left to do; everything done: the last block. -1 for an empty session.
export function resumeBlock(
  blocks: readonly (readonly RunningEntry[])[],
  skipped: readonly string[] = [],
): number {
  let latest = -1
  let latestAt = ''
  blocks.forEach((block, index) => {
    for (const entry of block) {
      for (const set of entry.sets) {
        if (set.completedAt === null) continue
        const at = new Date(set.completedAt as string).toISOString()
        if (at > latestAt) {
          latestAt = at
          latest = index
        }
      }
    }
  })
  if (latest >= 0) {
    if (isLeft(blocks[latest]!, skipped)) return latest
    const next = nextBlockLeft(blocks, latest, skipped)
    return next >= 0 ? next : blocks.length - 1
  }
  const first = blocks.findIndex((block) => isLeft(block, skipped))
  return first >= 0 ? first : blocks.length - 1
}
