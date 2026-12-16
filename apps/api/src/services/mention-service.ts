import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import type { Mention as PrismaMention } from '@prisma/client'
import type { Mention, MentionEntryType, MentionWithEntry } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import type { CreateMentionInput } from '../schemas/mention-schema.js'
import { createIdempotently } from './idempotency.js'

const PREVIEW_LENGTH = 80

// Array.from splits on code points, not UTF-16 code units — a plain
// `value.slice(0, PREVIEW_LENGTH)` can cut a surrogate pair (e.g. an emoji)
// in half, producing a mangled preview string.
function truncate(value: string): string {
  const codePoints = Array.from(value)
  return codePoints.length > PREVIEW_LENGTH ? `${codePoints.slice(0, PREVIEW_LENGTH).join('')}…` : value
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'
}

function toApiMention(mention: PrismaMention): Mention {
  return {
    ...mention,
    entryType: mention.entryType as MentionEntryType,
    createdAt: mention.createdAt.toISOString(),
  }
}

async function findOwnedPersonOrThrow(fastify: FastifyInstance, userId: string, personId: string): Promise<void> {
  const person = await fastify.prisma.person.findFirst({ where: { id: personId, userId } })
  if (!person) {
    throw new NexusError('PERSON_NOT_FOUND', 404, 'Person not found')
  }
}

// entryType/entryId is a polymorphic soft reference (no Prisma relation can
// span Note | Dream | Event) — verify the referenced Entry exists and is
// owned by the caller by querying the matching table directly.
async function assertEntryOwned(
  fastify: FastifyInstance,
  userId: string,
  entryType: MentionEntryType,
  entryId: string,
): Promise<void> {
  const found = await (entryType === 'note'
    ? fastify.prisma.note.findFirst({ where: { id: entryId, userId }, select: { id: true } })
    : entryType === 'dream'
      ? fastify.prisma.dream.findFirst({ where: { id: entryId, userId }, select: { id: true } })
      : fastify.prisma.event.findFirst({ where: { id: entryId, userId }, select: { id: true } }))

  if (!found) {
    throw new NexusError('ENTRY_NOT_FOUND', 404, 'Entry not found')
  }
}

export async function create(fastify: FastifyInstance, userId: string, body: CreateMentionInput): Promise<Mention> {
  await findOwnedPersonOrThrow(fastify, userId, body.personId)
  await assertEntryOwned(fastify, userId, body.entryType, body.entryId)

  return createIdempotently(
    fastify,
    userId,
    'mention',
    body.idempotencyKey,
    body,
    async (entityId) => {
      const existing = await fastify.prisma.mention.findFirst({ where: { id: entityId, userId } })
      return existing ? toApiMention(existing) : null
    },
    async () => {
      // A duplicate (personId, entryType, entryId) mention is treated as a
      // no-op success (AC4 doesn't require rejecting it) — return the
      // already-existing row instead of surfacing the unique-constraint
      // error to the caller.
      try {
        const mention = await fastify.prisma.mention.create({
          data: { personId: body.personId, userId, entryType: body.entryType, entryId: body.entryId },
        })
        return { id: mention.id, entity: toApiMention(mention) }
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          const existing = await fastify.prisma.mention.findFirstOrThrow({
            where: { personId: body.personId, entryType: body.entryType, entryId: body.entryId },
          })
          return { id: existing.id, entity: toApiMention(existing) }
        }
        throw err
      }
    },
  )
}

export async function listForPerson(
  fastify: FastifyInstance,
  userId: string,
  personId: string,
): Promise<MentionWithEntry[]> {
  await findOwnedPersonOrThrow(fastify, userId, personId)

  const mentions = await fastify.prisma.mention.findMany({
    where: { personId, userId },
    orderBy: { createdAt: 'desc' },
  })
  if (mentions.length === 0) {
    return []
  }

  const idsByType = { note: [] as string[], dream: [] as string[], event: [] as string[] }
  for (const mention of mentions) {
    idsByType[mention.entryType as MentionEntryType]?.push(mention.entryId)
  }

  const [notes, dreams, events] = await Promise.all([
    idsByType.note.length
      ? fastify.prisma.note.findMany({ where: { id: { in: idsByType.note } } })
      : Promise.resolve([]),
    idsByType.dream.length
      ? fastify.prisma.dream.findMany({ where: { id: { in: idsByType.dream } } })
      : Promise.resolve([]),
    idsByType.event.length
      ? fastify.prisma.event.findMany({ where: { id: { in: idsByType.event } } })
      : Promise.resolve([]),
  ])

  const previewById = new Map<string, { preview: string; date: string | null }>()
  for (const note of notes) {
    previewById.set(note.id, { preview: truncate(note.content), date: note.createdAt.toISOString() })
  }
  for (const dream of dreams) {
    previewById.set(dream.id, {
      preview: truncate(dream.title ?? dream.narrative),
      date: dream.createdAt.toISOString(),
    })
  }
  for (const event of events) {
    previewById.set(event.id, { preview: event.title, date: event.date.toISOString() })
  }

  // An Entry deleted after being mentioned (Mention rows are never cleaned up
  // from the Entry side, only from the Person side per AC3) falls back to a
  // generic placeholder rather than crashing the whole list on a missing map
  // entry.
  return mentions.map((mention) => {
    const preview = previewById.get(mention.entryId)
    return {
      ...toApiMention(mention),
      entryPreview: preview?.preview ?? '(deleted entry)',
      entryDate: preview?.date ?? null,
    }
  })
}

export async function deleteMention(fastify: FastifyInstance, userId: string, mentionId: string): Promise<void> {
  const mention = await fastify.prisma.mention.findFirst({ where: { id: mentionId, userId } })
  if (!mention) {
    throw new NexusError('MENTION_NOT_FOUND', 404, 'Mention not found')
  }
  // A second concurrent delete of the same mention (e.g. a double-tap) can
  // race this ownership check — same guard as person-service.ts/
  // dream-service.ts's runMutationOrNotFound, normalizing Prisma's "record
  // not found" into the same 404 instead of an unhandled 500.
  try {
    await fastify.prisma.mention.delete({ where: { id: mentionId } })
  } catch (err) {
    if (isRecordNotFound(err)) {
      throw new NexusError('MENTION_NOT_FOUND', 404, 'Mention not found')
    }
    throw err
  }
}
