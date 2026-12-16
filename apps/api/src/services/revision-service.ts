import type { FastifyInstance } from 'fastify'
import type { Card as PrismaCard, Event as PrismaEvent } from '@prisma/client'
import type { Card, EventKind, Review, Revision, RevisionEvent } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import { toApiCard } from './card-service.js'
import { toApiTask } from './task-service.js'
import { normalizeName } from './sort-service.js'
import { parisDate } from '../lib/day-keys.js'

// Epic 18 (FR-39) — things come back when useful: the notions to revise
// before an interview or a code correction, and the "à revoir" tile.

const MAX_ITEMS = 8
const UPCOMING_DAYS = 14
const REVIEW_TASKS = 2

// Inferred by rules — no Gemini quota spent on every event. "entretien" is
// ambiguous in French (a car service, a boiler check): those are excluded.
const INTERVIEW = /\b(entretien|interview|entrevue|recrutement)\b/
const NOT_AN_INTERVIEW =
  /\bentretien (de |du |de la |d'|des )?(voiture|chaudiere|velo|moto|vehicule|pneus?|jardin|maison|annuel de la chaudiere)\b/
const CORRECTION = /\b(correction|soutenance|evaluation|peer|examen|exam|partiel)s?\b/

export function inferEventKind(title: string, description: string | null): EventKind | null {
  const text = normalizeName(`${title} ${description ?? ''}`)
  if (INTERVIEW.test(text) && !NOT_AN_INTERVIEW.test(text)) {
    return 'interview'
  }
  if (CORRECTION.test(text)) {
    return 'correction'
  }
  return null
}

type EventWithMeta = PrismaEvent & { meta: { kind: string | null; source: string } | null }

function effectiveKind(event: EventWithMeta): { kind: EventKind | null; source: 'rule' | 'user' } {
  if (event.meta?.source === 'user') {
    return { kind: (event.meta.kind as EventKind | null) ?? null, source: 'user' }
  }
  return { kind: inferEventKind(event.title, event.description), source: 'rule' }
}

async function itemsFor(
  fastify: FastifyInstance,
  userId: string,
  event: PrismaEvent,
  kind: EventKind,
): Promise<Card[]> {
  let cards: PrismaCard[]
  if (kind === 'interview') {
    // The application whose company the event names first, then the notions
    // stumbled on in any other interview.
    const eventText = normalizeName(`${event.title} ${event.description ?? ''}`)
    const applications = await fastify.prisma.jobApplication.findMany({
      where: { userId },
      select: { id: true, company: true },
    })
    const matching = applications
      .filter((a) => eventText.includes(normalizeName(a.company)))
      .map((a) => a.id)
    const interviewCards = await fastify.prisma.card.findMany({
      where: { userId, applicationId: { not: null } },
      orderBy: { createdAt: 'desc' },
    })
    cards = [
      ...interviewCards.filter((c) => matching.includes(c.applicationId!)),
      ...interviewCards.filter((c) => !matching.includes(c.applicationId!)),
    ]
  } else {
    const school = await fastify.prisma.card.findMany({
      where: { userId, context: 'school' },
      orderBy: { createdAt: 'desc' },
    })
    cards = [
      ...school.filter((c) => c.kind === 'stumble'),
      ...school.filter((c) => c.kind !== 'stumble'),
    ]
  }
  return cards.slice(0, MAX_ITEMS).map(toApiCard)
}

function toRevisionEvent(
  event: EventWithMeta,
  kind: EventKind,
  source: 'rule' | 'user',
  itemCount: number,
): RevisionEvent {
  return {
    eventId: event.id,
    title: event.title,
    date: event.date.toISOString().slice(0, 10),
    startTime: event.startTime,
    kind,
    kindSource: source,
    itemCount,
  }
}

// Interviews and corrections in the next two weeks (today included).
export async function upcoming(
  fastify: FastifyInstance,
  userId: string,
  now = new Date(),
): Promise<RevisionEvent[]> {
  const today = parisDate(now)
  const until = new Date(`${today}T00:00:00Z`)
  until.setUTCDate(until.getUTCDate() + UPCOMING_DAYS)
  const events = await fastify.prisma.event.findMany({
    where: { userId, date: { gte: new Date(`${today}T00:00:00Z`), lte: until } },
    include: { meta: { select: { kind: true, source: true } } },
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
  })
  const result: RevisionEvent[] = []
  for (const event of events) {
    const { kind, source } = effectiveKind(event)
    if (kind) {
      const items = await itemsFor(fastify, userId, event, kind)
      result.push(toRevisionEvent(event, kind, source, items.length))
    }
  }
  return result
}

async function ownedEvent(
  fastify: FastifyInstance,
  userId: string,
  eventId: string,
): Promise<EventWithMeta> {
  const event = await fastify.prisma.event.findFirst({
    where: { id: eventId, userId },
    include: { meta: { select: { kind: true, source: true } } },
  })
  if (!event) {
    throw new NexusError('EVENT_NOT_FOUND', 404, 'Event not found')
  }
  return event
}

export async function forEvent(
  fastify: FastifyInstance,
  userId: string,
  eventId: string,
): Promise<Revision> {
  const event = await ownedEvent(fastify, userId, eventId)
  const { kind, source } = effectiveKind(event)
  if (!kind) {
    throw new NexusError(
      'NOT_A_REVISION_EVENT',
      404,
      'This event is neither an interview nor a correction',
    )
  }
  const items = await itemsFor(fastify, userId, event, kind)
  return { event: toRevisionEvent(event, kind, source, items.length), items }
}

// Mel corrects the inferred kind (null = "neither").
export async function setKind(
  fastify: FastifyInstance,
  userId: string,
  eventId: string,
  kind: EventKind | null,
): Promise<{ eventId: string; kind: EventKind | null }> {
  await ownedEvent(fastify, userId, eventId)
  await fastify.prisma.eventMeta.upsert({
    where: { eventId },
    create: { eventId, userId, kind, source: 'user' },
    update: { kind, source: 'user' },
  })
  return { eventId, kind }
}

// "À revoir": what's due (today or late) and one card to revisit — the one
// reviewed longest ago (never reviewed first).
export async function review(
  fastify: FastifyInstance,
  userId: string,
  now = new Date(),
): Promise<Review> {
  const today = new Date(`${parisDate(now)}T00:00:00Z`)
  const [tasks, card] = await Promise.all([
    fastify.prisma.task.findMany({
      where: { userId, doneAt: null, dueDate: { lte: today } },
      orderBy: [{ dueDate: 'asc' }, { dueTime: { sort: 'asc', nulls: 'first' } }],
      take: REVIEW_TASKS,
    }),
    fastify.prisma.card.findFirst({
      where: { userId },
      orderBy: [{ reviewedAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
    }),
  ])
  return { tasks: tasks.map(toApiTask), card: card ? toApiCard(card) : null }
}

export async function markReviewed(
  fastify: FastifyInstance,
  userId: string,
  cardId: string,
): Promise<Card> {
  const result = await fastify.prisma.card.updateMany({
    where: { id: cardId, userId },
    data: { reviewedAt: new Date() },
  })
  if (result.count === 0) {
    throw new NexusError('CARD_NOT_FOUND', 404, 'Card not found')
  }
  const card = await fastify.prisma.card.findFirstOrThrow({ where: { id: cardId, userId } })
  return toApiCard(card)
}
