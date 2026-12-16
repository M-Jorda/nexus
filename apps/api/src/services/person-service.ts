import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import type { Person as PrismaPerson } from '@prisma/client'
import type { Person, PersonLink } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import type { CreatePersonInput, ListPeopleQuery, UpdatePersonInput } from '../schemas/person-schema.js'
import { createIdempotently } from './idempotency.js'

function toLinks(value: Prisma.JsonValue | null): PersonLink[] {
  return Array.isArray(value) ? (value as unknown as PersonLink[]) : []
}

// Prisma returns Date objects and an untyped Json column; the API contract
// (packages/types) uses ISO strings and a typed PersonLink[] — convert at the
// service boundary, same as dream-service.ts's toApiDream.
function toApiPerson(person: PrismaPerson): Person {
  return {
    ...person,
    photoUrl: person.photoUrl ?? null,
    relationType: person.relationType ?? null,
    note: person.note ?? null,
    birthday: person.birthday ?? null,
    links: toLinks(person.links),
    createdAt: person.createdAt.toISOString(),
    updatedAt: person.updatedAt.toISOString(),
  }
}

async function findOwnedOrThrow(fastify: FastifyInstance, userId: string, personId: string): Promise<PrismaPerson> {
  const person = await fastify.prisma.person.findFirst({ where: { id: personId, userId } })
  if (!person) {
    throw new NexusError('PERSON_NOT_FOUND', 404, 'Person not found')
  }
  return person
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'
}

async function runMutationOrNotFound<T>(mutation: () => Promise<T>): Promise<T> {
  try {
    return await mutation()
  } catch (err) {
    if (isRecordNotFound(err)) {
      throw new NexusError('PERSON_NOT_FOUND', 404, 'Person not found')
    }
    throw err
  }
}

export async function create(fastify: FastifyInstance, userId: string, body: CreatePersonInput): Promise<Person> {
  return createIdempotently(
    fastify,
    userId,
    'person',
    body.idempotencyKey,
    body,
    async (entityId) => {
      const existing = await fastify.prisma.person.findFirst({ where: { id: entityId, userId } })
      return existing ? toApiPerson(existing) : null
    },
    async () => {
      const person = await fastify.prisma.person.create({
        data: {
          userId,
          name: body.name,
          photoUrl: body.photoUrl ?? null,
          relationType: body.relationType ?? null,
          note: body.note ?? null,
          links: body.links as unknown as Prisma.InputJsonValue,
          birthday: body.birthday ?? null,
        },
      })
      return { id: person.id, entity: toApiPerson(person) }
    },
  )
}

export async function list(fastify: FastifyInstance, userId: string, query: ListPeopleQuery): Promise<Person[]> {
  const people = await fastify.prisma.person.findMany({
    where: {
      userId,
      ...(query.q && { name: { contains: query.q, mode: 'insensitive' } }),
    },
    orderBy: { name: 'asc' },
  })
  return people.map(toApiPerson)
}

export async function get(fastify: FastifyInstance, userId: string, personId: string): Promise<Person> {
  const person = await findOwnedOrThrow(fastify, userId, personId)
  return toApiPerson(person)
}

export async function update(
  fastify: FastifyInstance,
  userId: string,
  personId: string,
  body: UpdatePersonInput,
): Promise<Person> {
  await findOwnedOrThrow(fastify, userId, personId)

  const person = await runMutationOrNotFound(() =>
    fastify.prisma.person.update({
      where: { id: personId },
      data: {
        name: body.name,
        photoUrl: body.photoUrl ?? null,
        relationType: body.relationType ?? null,
        note: body.note ?? null,
        links: body.links as unknown as Prisma.InputJsonValue,
        ...(body.birthday !== undefined ? { birthday: body.birthday } : {}),
      },
    }),
  )
  return toApiPerson(person)
}

// Mentions cascade-delete via the Prisma relation's onDelete: Cascade — the
// Notes/Dreams/Events they pointed at are never touched (AC3), since Mention
// only holds a polymorphic entryType/entryId, not a real FK to those tables.
export async function deletePerson(fastify: FastifyInstance, userId: string, personId: string): Promise<void> {
  await findOwnedOrThrow(fastify, userId, personId)
  await runMutationOrNotFound(() => fastify.prisma.person.delete({ where: { id: personId } }))
}
