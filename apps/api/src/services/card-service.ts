import type { FastifyInstance } from 'fastify'
import type { Card as PrismaCard } from '@prisma/client'
import type { Card, CardContext, CardKind, ItemOrigin } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import type { SaveCardInput } from '../schemas/memoire-schema.js'

// Epic 17 (FR-36) — knowledge cards ("notion") and coding stumbles ("stumble").

const notFound = () => new NexusError('CARD_NOT_FOUND', 404, 'Card not found')

export function toApiCard(card: PrismaCard): Card {
  return {
    id: card.id,
    kind: card.kind as CardKind,
    title: card.title,
    body: card.body,
    problem: card.problem,
    fix: card.fix,
    project: card.project,
    context: card.context as CardContext | null,
    origin: card.origin as ItemOrigin,
    sourceNoteId: card.sourceNoteId,
    habitId: card.habitId,
    source: card.source,
    personId: card.personId,
    createdAt: card.createdAt.toISOString(),
    updatedAt: card.updatedAt.toISOString(),
  }
}

function fields(body: SaveCardInput) {
  return {
    kind: body.kind,
    title: body.title,
    body: body.body,
    problem: body.problem,
    fix: body.fix,
    project: body.project,
    context: body.context ?? null,
    ...(body.source !== undefined && { source: body.source }),
  }
}

export async function list(
  fastify: FastifyInstance,
  userId: string,
  filter: {
    kind?: CardKind | undefined
    context?: CardContext | undefined
    habitId?: string | undefined
    personId?: string | undefined
  },
): Promise<Card[]> {
  const cards = await fastify.prisma.card.findMany({
    where: {
      userId,
      ...(filter.kind ? { kind: filter.kind } : {}),
      ...(filter.context ? { context: filter.context } : {}),
      ...(filter.habitId ? { habitId: filter.habitId } : {}),
      ...(filter.personId ? { personId: filter.personId } : {}),
    },
    orderBy: { createdAt: 'desc' },
  })
  return cards.map(toApiCard)
}

export async function get(fastify: FastifyInstance, userId: string, id: string): Promise<Card> {
  const card = await fastify.prisma.card.findFirst({ where: { id, userId } })
  if (!card) {
    throw notFound()
  }
  return toApiCard(card)
}

export async function create(
  fastify: FastifyInstance,
  userId: string,
  body: SaveCardInput,
): Promise<Card> {
  return toApiCard(await fastify.prisma.card.create({ data: { userId, ...fields(body) } }))
}

export async function update(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  body: SaveCardInput,
): Promise<Card> {
  const result = await fastify.prisma.card.updateMany({ where: { id, userId }, data: fields(body) })
  if (result.count === 0) {
    throw notFound()
  }
  return get(fastify, userId, id)
}

export async function remove(fastify: FastifyInstance, userId: string, id: string): Promise<void> {
  const result = await fastify.prisma.card.deleteMany({ where: { id, userId } })
  if (result.count === 0) {
    throw notFound()
  }
}
