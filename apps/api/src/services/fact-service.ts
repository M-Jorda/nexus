import type { FastifyInstance } from 'fastify'
import type { Fact as PrismaFact } from '@prisma/client'
import type { Fact, ItemOrigin } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import type { CreateFactInput } from '../schemas/memoire-schema.js'

// Epic 17 (FR-35) — short facts on a Person's or a Place's card.

const notFound = () => new NexusError('FACT_NOT_FOUND', 404, 'Fact not found')

export function toApiFact(fact: PrismaFact): Fact {
  return {
    id: fact.id,
    personId: fact.personId,
    placeId: fact.placeId,
    text: fact.text,
    origin: fact.origin as ItemOrigin,
    sourceNoteId: fact.sourceNoteId,
    createdAt: fact.createdAt.toISOString(),
    updatedAt: fact.updatedAt.toISOString(),
  }
}

type Subject = { personId: string } | { placeId: string }

// Exactly one id, never an undefined filter: Prisma drops undefined keys, so
// `{ id: undefined }` would match any row (the schemas already refuse it —
// this keeps the service safe on its own).
function toSubject(input: {
  personId?: string | undefined
  placeId?: string | undefined
}): Subject {
  if (input.personId && !input.placeId) {
    return { personId: input.personId }
  }
  if (input.placeId && !input.personId) {
    return { placeId: input.placeId }
  }
  throw new NexusError('VALIDATION_ERROR', 400, 'A fact belongs to exactly one person or one place')
}

// The subject must be Mel's own — never attach a fact to someone else's row.
async function assertSubjectOwned(
  fastify: FastifyInstance,
  userId: string,
  subject: Subject,
): Promise<void> {
  const found =
    'personId' in subject
      ? await fastify.prisma.person.findFirst({
          where: { id: subject.personId, userId },
          select: { id: true },
        })
      : await fastify.prisma.place.findFirst({
          where: { id: subject.placeId, userId },
          select: { id: true },
        })
  if (!found) {
    throw new NexusError(
      'personId' in subject ? 'PERSON_NOT_FOUND' : 'PLACE_NOT_FOUND',
      404,
      'Subject not found',
    )
  }
}

export async function list(
  fastify: FastifyInstance,
  userId: string,
  input: { personId?: string | undefined; placeId?: string | undefined },
): Promise<Fact[]> {
  const subject = toSubject(input)
  await assertSubjectOwned(fastify, userId, subject)
  const facts = await fastify.prisma.fact.findMany({
    where: { userId, ...subject },
    orderBy: { createdAt: 'desc' },
  })
  return facts.map(toApiFact)
}

export async function create(
  fastify: FastifyInstance,
  userId: string,
  body: CreateFactInput,
): Promise<Fact> {
  const subject = toSubject(body)
  await assertSubjectOwned(fastify, userId, subject)
  const fact = await fastify.prisma.fact.create({ data: { userId, ...subject, text: body.text } })
  return toApiFact(fact)
}

export async function update(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  text: string,
): Promise<Fact> {
  const result = await fastify.prisma.fact.updateMany({ where: { id, userId }, data: { text } })
  if (result.count === 0) {
    throw notFound()
  }
  return toApiFact((await fastify.prisma.fact.findFirst({ where: { id, userId } }))!)
}

export async function remove(fastify: FastifyInstance, userId: string, id: string): Promise<void> {
  const result = await fastify.prisma.fact.deleteMany({ where: { id, userId } })
  if (result.count === 0) {
    throw notFound()
  }
}
