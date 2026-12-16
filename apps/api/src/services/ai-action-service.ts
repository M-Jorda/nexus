import type { FastifyInstance } from 'fastify'
import { Prisma, type AiAction as PrismaAiAction, type PrismaClient } from '@prisma/client'
import type { AiAction, AiActionEntity, AiActionStatus } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'

// Epic 17 (FR-42) — "Ce que l'IA a fait": every AI write, with undo.

type Tx = Prisma.TransactionClient | PrismaClient

const EXCERPT_LENGTH = 60

export interface RecordAiActionInput {
  userId: string
  sourceNoteId: string | null
  action: AiAction['action']
  entityType: AiActionEntity
  entityId: string
  summary: string
  snapshot?: Prisma.InputJsonValue
}

// Called by the sorting worker (Story 17.2) inside the same transaction as
// the write it describes, so a logged action always exists and vice versa.
export async function record(tx: Tx, input: RecordAiActionInput): Promise<void> {
  await tx.aiAction.create({
    data: {
      userId: input.userId,
      sourceNoteId: input.sourceNoteId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      summary: input.summary,
      snapshot: input.snapshot ?? Prisma.JsonNull,
    },
  })
}

function toApiAiAction(row: PrismaAiAction, excerpts: Map<string, string>): AiAction {
  return {
    id: row.id,
    action: row.action as AiAction['action'],
    entityType: row.entityType as AiActionEntity,
    entityId: row.entityId,
    summary: row.summary,
    status: row.status as AiActionStatus,
    sourceNoteId: row.sourceNoteId,
    sourceNoteExcerpt: row.sourceNoteId ? (excerpts.get(row.sourceNoteId) ?? null) : null,
    createdAt: row.createdAt.toISOString(),
    undoneAt: row.undoneAt?.toISOString() ?? null,
  }
}

export async function list(
  fastify: FastifyInstance,
  userId: string,
  limit: number,
): Promise<AiAction[]> {
  const rows = await fastify.prisma.aiAction.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: limit,
  })
  return withExcerpts(fastify, userId, rows)
}

async function withExcerpts(
  fastify: FastifyInstance,
  userId: string,
  rows: PrismaAiAction[],
): Promise<AiAction[]> {
  const noteIds = [
    ...new Set(rows.map((row) => row.sourceNoteId).filter((id): id is string => id !== null)),
  ]
  const notes = await fastify.prisma.note.findMany({
    where: { userId, id: { in: noteIds } },
    select: { id: true, content: true },
  })
  const excerpts = new Map(
    notes.map((note) => [note.id, note.content.trim().slice(0, EXCERPT_LENGTH)]),
  )
  return rows.map((row) => toApiAiAction(row, excerpts))
}

// Delete the entity an AI "create" produced. Already gone (Mel deleted it)
// is fine — the undo just records itself.
async function deleteCreated(
  tx: Prisma.TransactionClient,
  userId: string,
  action: PrismaAiAction,
): Promise<void> {
  const where = { id: action.entityId, userId }
  switch (action.entityType as AiActionEntity) {
    case 'task':
      await tx.task.deleteMany({ where })
      return
    case 'event':
      await tx.event.deleteMany({ where })
      return
    case 'card':
      await tx.card.deleteMany({ where })
      return
    case 'fact':
      await tx.fact.deleteMany({ where })
      return
    // Story 18.1. An application's interviews go with it (cascade); its
    // notion cards stay (their own log rows undo them).
    case 'application':
      await tx.jobApplication.deleteMany({ where })
      return
    case 'interview':
      await tx.jobInterview.deleteMany({ where: { id: action.entityId, application: { userId } } })
      return
    case 'recipe_draft':
      await tx.recipeDraft.deleteMany({ where })
      return
    case 'place':
    case 'person': {
      // Facts attached to it disappear with it (cascade) — mark their own
      // log rows undone too, so the log never offers an undo that can't act.
      const subject =
        action.entityType === 'place' ? { placeId: action.entityId } : { personId: action.entityId }
      const facts = await tx.fact.findMany({ where: { userId, ...subject }, select: { id: true } })
      await tx.aiAction.updateMany({
        where: {
          userId,
          entityType: 'fact',
          entityId: { in: facts.map((fact) => fact.id) },
          status: 'applied',
        },
        data: { status: 'undone', undoneAt: new Date() },
      })
      if (action.entityType === 'place') {
        await tx.place.deleteMany({ where })
      } else {
        await tx.person.deleteMany({ where })
      }
      return
    }
  }
}

export async function undo(
  fastify: FastifyInstance,
  userId: string,
  id: string,
): Promise<AiAction> {
  await fastify.prisma.$transaction(async (tx) => {
    const action = await tx.aiAction.findFirst({ where: { id, userId } })
    if (!action) {
      throw new NexusError('AI_ACTION_NOT_FOUND', 404, 'AI action not found')
    }
    // Conditional flip first: a double tap (or two devices) can't undo twice.
    const flipped = await tx.aiAction.updateMany({
      where: { id, userId, status: 'applied' },
      data: { status: 'undone', undoneAt: new Date() },
    })
    if (flipped.count === 0) {
      throw new NexusError('AI_ACTION_NOT_UNDOABLE', 409, 'This AI action cannot be undone')
    }
    if (action.action === 'create') {
      await deleteCreated(tx, userId, action)
    } else if (action.action === 'update_application') {
      const before = (action.snapshot as { status?: string } | null)?.status ?? 'applied'
      await tx.jobApplication.updateMany({
        where: { id: action.entityId, userId },
        data: { status: before },
      })
    } else if (action.action === 'set_birthday') {
      const before = (action.snapshot as { birthday?: string | null } | null)?.birthday ?? null
      await tx.person.updateMany({
        where: { id: action.entityId, userId },
        data: { birthday: before },
      })
    }
  })
  const row = await fastify.prisma.aiAction.findFirst({ where: { id, userId } })
  const [updated] = await withExcerpts(fastify, userId, row ? [row] : [])
  if (!updated) {
    throw new NexusError('AI_ACTION_NOT_FOUND', 404, 'AI action not found')
  }
  return updated
}
