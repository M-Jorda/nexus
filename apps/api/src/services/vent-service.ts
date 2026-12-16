import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { buildVent, ventLineOf, type Vent } from '@nexus/types'
import { toApiCard } from './card-service.js'
import { mondayOf, parisDate } from '../lib/day-keys.js'

// Epic 24 — La Voie, le Vent (Musashi's Wind scroll: know the other
// schools). Notions carry the school they came from: a book, a video, an
// article, someone. The Vent gathers them by school.

export async function getVent(
  fastify: FastifyInstance,
  userId: string,
  now = new Date(),
): Promise<Vent> {
  const prisma = fastify.prisma as unknown as PrismaClient
  const cards = await prisma.card.findMany({
    where: { userId, source: { not: null } },
    orderBy: { createdAt: 'desc' },
  })
  // Story 27.3: computed with the phone's own function (@nexus/types).
  return buildVent(cards.map(toApiCard), mondayOf(parisDate(now)))
}

// For the Sunday review.
export async function ventLine(
  prisma: PrismaClient,
  userId: string,
  since: Date,
): Promise<string | null> {
  const cards = await prisma.card.findMany({
    where: { userId, source: { not: null }, createdAt: { gte: since } },
    select: { source: true },
  })
  // The line shared with the phone's review since 2026-10-12 (@nexus/types ventLineOf).
  return ventLineOf(cards.map((card) => card.source!))
}
