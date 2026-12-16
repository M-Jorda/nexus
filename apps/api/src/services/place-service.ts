import type { FastifyInstance } from 'fastify'
import type { Place as PrismaPlace } from '@prisma/client'
import type { ItemOrigin, Place } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import type { SavePlaceInput } from '../schemas/memoire-schema.js'

// Epic 17 (FR-35) — places, structured like people.

const notFound = () => new NexusError('PLACE_NOT_FOUND', 404, 'Place not found')

function toApiPlace(place: PrismaPlace & { _count: { facts: number } }): Place {
  return {
    id: place.id,
    name: place.name,
    address: place.address,
    note: place.note,
    factCount: place._count.facts,
    origin: place.origin as ItemOrigin,
    sourceNoteId: place.sourceNoteId,
    createdAt: place.createdAt.toISOString(),
    updatedAt: place.updatedAt.toISOString(),
  }
}

const withCount = { _count: { select: { facts: true } } } as const

export async function list(fastify: FastifyInstance, userId: string): Promise<Place[]> {
  const places = await fastify.prisma.place.findMany({
    where: { userId },
    orderBy: { name: 'asc' },
    include: withCount,
  })
  return places.map(toApiPlace)
}

export async function get(fastify: FastifyInstance, userId: string, id: string): Promise<Place> {
  const place = await fastify.prisma.place.findFirst({ where: { id, userId }, include: withCount })
  if (!place) {
    throw notFound()
  }
  return toApiPlace(place)
}

export async function create(
  fastify: FastifyInstance,
  userId: string,
  body: SavePlaceInput,
): Promise<Place> {
  const place = await fastify.prisma.place.create({
    data: { userId, name: body.name, address: body.address, note: body.note },
    include: withCount,
  })
  return toApiPlace(place)
}

export async function update(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  body: SavePlaceInput,
): Promise<Place> {
  const result = await fastify.prisma.place.updateMany({
    where: { id, userId },
    data: { name: body.name, address: body.address, note: body.note },
  })
  if (result.count === 0) {
    throw notFound()
  }
  return get(fastify, userId, id)
}

// Its facts go with it (onDelete: Cascade).
export async function remove(fastify: FastifyInstance, userId: string, id: string): Promise<void> {
  const result = await fastify.prisma.place.deleteMany({ where: { id, userId } })
  if (result.count === 0) {
    throw notFound()
  }
}
