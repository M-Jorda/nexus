import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'

// Reuses the same SyncOperation ledger `/sync` already relies on (Story 10.2
// AC2) to close the "online-first, offline-fallback" duplicate-create risk
// documented in deferred-work.md (Epic 10 review): a mobile hook generates
// its record's id *before* attempting the network call and reuses that same
// id as the WatermelonDB fallback row's id if the request appears to fail
// (see apps/mobile/src/hooks/useNotes.ts etc.) — if the online call actually
// succeeded before the client gave up on it, the offline row it wrote next
// eventually replays through `/sync` with `idempotencyKey: record.id`
// (sync-executor.ts). Recording that same key here means that later `/sync`
// retry is recognized as already-applied (processSyncBatch's own ledger
// check runs first and short-circuits on it) instead of creating a second
// row.
//
// Only the classic *create* routes need this — update/delete are already
// naturally idempotent (PUT replaces the whole row, DELETE is a no-op the
// second time) and were never in scope for this class of bug.
//
// Known residual gap: the "does a ledger row already exist" check and
// `doCreate()` below are not atomic with each other, so two genuinely
// *concurrent* requests carrying the identical idempotencyKey could both
// pass the check and both create a real entity (only the second one's
// ledger insert would then lose the P2002 race, not its create). This is
// deliberately not closed with a lock here: every call site mints a fresh
// id per mutation invocation (see useNotes.ts's `useCreateNote` etc.) and
// this app's axios client has no same-body auto-retry (only a 401→refresh
// retry, which never reaches a route handler the first time), so nothing
// in the actual call graph can produce two truly concurrent requests
// sharing one key. The scenario this function exists to fix — an online
// call that actually succeeded before the client gave up on it, followed
// much later by a separate offline-fallback write and its own `/sync` —
// is strictly sequential in time, and that path is fully covered.
export async function createIdempotently<T>(
  fastify: FastifyInstance,
  userId: string,
  entityType: string,
  idempotencyKey: string | undefined,
  payload: unknown,
  fetchById: (entityId: string) => Promise<T | null>,
  doCreate: () => Promise<{ id: string; entity: T }>,
): Promise<T> {
  if (idempotencyKey) {
    const existingOp = await fastify.prisma.syncOperation.findUnique({ where: { idempotencyKey } })
    if (existingOp && existingOp.userId === userId && existingOp.entityType === entityType) {
      const existingEntity = await fetchById(existingOp.entityId)
      if (existingEntity) {
        return existingEntity
      }
      // The ledger row survives without its entity only in a narrow window
      // (e.g. the entity was deleted seconds after this same key was first
      // recorded) — fall through and create fresh rather than getting stuck
      // returning nothing for a key that will never resolve to an entity
      // again.
    }
  }

  const { id, entity } = await doCreate()

  if (idempotencyKey) {
    // Same "another request already inserted this key" race as
    // sync-service.ts::recordOutcome — e.g. this exact request racing its
    // own client-side retry. Whichever request wins the ledger insert, the
    // entity *this* request just created still exists and is still the
    // right thing to hand back to its own caller, so a P2002 here is not an
    // error worth surfacing.
    await fastify.prisma.syncOperation
      .create({
        data: {
          userId,
          idempotencyKey,
          operationType: 'create',
          entityType,
          entityId: id,
          payload: payload as Prisma.InputJsonValue,
          clientTimestamp: new Date(),
          success: true,
        },
      })
      .catch((err: unknown) => {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          return
        }
        throw err
      })
  }

  return entity
}
