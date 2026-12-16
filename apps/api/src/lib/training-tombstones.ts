import type { Prisma } from '@prisma/client'

// Story 12.3 (review): conflict rule between server-side deletions and the
// phone's offline edits — the explicit delete wins. Every training row
// deleted server-side (web DELETE, a web full-tree PUT dropping a row, a sync
// delete) is recorded here; the sync handlers then answer a pending upsert of
// that row ENTITY_DELETED, and of one of its children PARENT_DELETED, so the
// phone drops them instead of resurrecting the row or retrying forever.

export type TrainingEntityType = 'workout_log' | 'workout_exercise' | 'workout_set'

type Tx = Prisma.TransactionClient

export async function recordTombstones(
  tx: Tx,
  userId: string,
  rows: Array<{ entityType: TrainingEntityType; entityId: string }>,
): Promise<void> {
  if (rows.length === 0) {
    return
  }
  await tx.trainingTombstone.createMany({
    data: rows.map((row) => ({ userId, ...row })),
    skipDuplicates: true,
  })
}

export async function isTombstoned(
  tx: Tx,
  userId: string,
  entityType: TrainingEntityType,
  entityId: string,
): Promise<boolean> {
  const tombstone = await tx.trainingTombstone.findUnique({
    where: { entityType_entityId: { entityType, entityId } },
    select: { userId: true },
  })
  return tombstone !== null && tombstone.userId === userId
}

// Tombstones for a whole subtree about to be deleted (the DB cascade removes
// the children silently, so their ids must be captured first).
export async function tombstoneEntries(tx: Tx, userId: string, entryIds: string[]): Promise<void> {
  if (entryIds.length === 0) {
    return
  }
  const sets = await tx.workoutSet.findMany({
    where: { workoutExerciseId: { in: entryIds } },
    select: { id: true },
  })
  await recordTombstones(tx, userId, [
    ...entryIds.map((entityId) => ({ entityType: 'workout_exercise' as const, entityId })),
    ...sets.map((set) => ({ entityType: 'workout_set' as const, entityId: set.id })),
  ])
}

export async function tombstoneWorkoutLog(
  tx: Tx,
  userId: string,
  workoutLogId: string,
): Promise<void> {
  const entries = await tx.workoutExercise.findMany({
    where: { workoutLogId },
    select: { id: true },
  })
  await recordTombstones(tx, userId, [{ entityType: 'workout_log', entityId: workoutLogId }])
  await tombstoneEntries(
    tx,
    userId,
    entries.map((entry) => entry.id),
  )
}
