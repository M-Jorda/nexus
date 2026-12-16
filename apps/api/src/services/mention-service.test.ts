import { describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import * as mentionService from './mention-service.js'

const USER_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222'
const PERSON_ID = 'person-1'
const NOTE_ID = 'note-1'
const OTHER_USER_NOTE_ID = 'note-2'

interface FakeMention {
  id: string
  personId: string
  userId: string
  entryType: string
  entryId: string
  createdAt: Date
}

function makeFakeFastify(): FastifyInstance {
  const mentions = new Map<string, FakeMention>()
  const people = new Map([[PERSON_ID, { id: PERSON_ID, userId: USER_ID }]])
  const notes = new Map([
    [NOTE_ID, { id: NOTE_ID, userId: USER_ID, content: 'Had lunch with Ada about the project roadmap', createdAt: new Date(2026, 0, 1) }],
    [OTHER_USER_NOTE_ID, { id: OTHER_USER_NOTE_ID, userId: OTHER_USER_ID, content: 'Not mine', createdAt: new Date(2026, 0, 1) }],
  ])
  const dreams = new Map<string, { id: string; userId: string; title: string | null; narrative: string; createdAt: Date }>()
  const events = new Map<string, { id: string; userId: string; title: string; date: Date }>()
  let counter = 0

  return {
    prisma: {
      person: {
        findFirst: async ({ where }: { where: { id: string; userId: string } }) => {
          const person = people.get(where.id)
          if (!person || person.userId !== where.userId) return null
          return { ...person }
        },
      },
      note: {
        findFirst: async ({ where }: { where: { id: string; userId: string } }) => {
          const note = notes.get(where.id)
          if (!note || note.userId !== where.userId) return null
          return { id: note.id }
        },
        findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
          [...notes.values()].filter((n) => where.id.in.includes(n.id)),
      },
      dream: {
        findFirst: async () => null,
        findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
          [...dreams.values()].filter((d) => where.id.in.includes(d.id)),
      },
      event: {
        findFirst: async () => null,
        findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
          [...events.values()].filter((e) => where.id.in.includes(e.id)),
      },
      syncOperation: {
        findUnique: async () => null,
        create: async ({ data }: { data: unknown }) => data,
      },
      mention: {
        create: async ({ data }: { data: { personId: string; userId: string; entryType: string; entryId: string } }) => {
          const duplicate = [...mentions.values()].find(
            (m) => m.personId === data.personId && m.entryType === data.entryType && m.entryId === data.entryId,
          )
          if (duplicate) {
            throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
              code: 'P2002',
              clientVersion: '5.22.0',
            })
          }
          counter += 1
          const mention: FakeMention = { id: `mention-${counter}`, ...data, createdAt: new Date(2026, 0, counter) }
          mentions.set(mention.id, mention)
          return { ...mention }
        },
        findFirst: async ({ where }: { where: { id?: string; userId: string; personId?: string; entryType?: string; entryId?: string } }) => {
          const found = [...mentions.values()].find(
            (m) =>
              m.userId === where.userId &&
              (where.id === undefined || m.id === where.id) &&
              (where.personId === undefined || m.personId === where.personId) &&
              (where.entryType === undefined || m.entryType === where.entryType) &&
              (where.entryId === undefined || m.entryId === where.entryId),
          )
          return found ? { ...found } : null
        },
        findFirstOrThrow: async (args: { where: { personId: string; entryType: string; entryId: string } }) => {
          const found = [...mentions.values()].find(
            (m) => m.personId === args.where.personId && m.entryType === args.where.entryType && m.entryId === args.where.entryId,
          )
          if (!found) throw new Error('not found')
          return { ...found }
        },
        findMany: async ({ where }: { where: { personId: string; userId: string } }) =>
          [...mentions.values()]
            .filter((m) => m.personId === where.personId && m.userId === where.userId)
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            .map((m) => ({ ...m })),
        delete: async ({ where }: { where: { id: string } }) => {
          const mention = mentions.get(where.id)
          mentions.delete(where.id)
          return mention
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any
}

describe('mention-service', () => {
  describe('create', () => {
    it('AC4: links the Person to the Entry', async () => {
      const fastify = makeFakeFastify()
      const mention = await mentionService.create(fastify, USER_ID, { personId: PERSON_ID, entryType: 'note', entryId: NOTE_ID })

      expect(mention.personId).toBe(PERSON_ID)
      expect(mention.entryType).toBe('note')
      expect(mention.entryId).toBe(NOTE_ID)
    })

    it('a duplicate (personId, entryType, entryId) mention is a no-op returning the existing row', async () => {
      const fastify = makeFakeFastify()
      const first = await mentionService.create(fastify, USER_ID, { personId: PERSON_ID, entryType: 'note', entryId: NOTE_ID })
      const second = await mentionService.create(fastify, USER_ID, { personId: PERSON_ID, entryType: 'note', entryId: NOTE_ID })

      expect(second.id).toBe(first.id)
    })

    it('throws PERSON_NOT_FOUND when the Person is not owned by the caller', async () => {
      const fastify = makeFakeFastify()
      await expect(
        mentionService.create(fastify, OTHER_USER_ID, { personId: PERSON_ID, entryType: 'note', entryId: NOTE_ID }),
      ).rejects.toMatchObject({ code: 'PERSON_NOT_FOUND', statusCode: 404 })
    })

    it('throws ENTRY_NOT_FOUND when the Entry is not owned by the caller', async () => {
      const fastify = makeFakeFastify()
      await expect(
        mentionService.create(fastify, USER_ID, { personId: PERSON_ID, entryType: 'note', entryId: OTHER_USER_NOTE_ID }),
      ).rejects.toMatchObject({ code: 'ENTRY_NOT_FOUND', statusCode: 404 })
    })
  })

  describe('listForPerson', () => {
    it('AC4: returns mentions with an entry preview', async () => {
      const fastify = makeFakeFastify()
      await mentionService.create(fastify, USER_ID, { personId: PERSON_ID, entryType: 'note', entryId: NOTE_ID })

      const results = await mentionService.listForPerson(fastify, USER_ID, PERSON_ID)
      expect(results).toHaveLength(1)
      expect(results[0]?.entryPreview).toContain('Had lunch with Ada')
    })
  })

  describe('deleteMention', () => {
    it('AC5: removes the link without touching the Entry', async () => {
      const fastify = makeFakeFastify()
      const mention = await mentionService.create(fastify, USER_ID, { personId: PERSON_ID, entryType: 'note', entryId: NOTE_ID })

      await mentionService.deleteMention(fastify, USER_ID, mention.id)

      const results = await mentionService.listForPerson(fastify, USER_ID, PERSON_ID)
      expect(results).toHaveLength(0)
      const note = await fastify.prisma.note.findFirst({ where: { id: NOTE_ID, userId: USER_ID } })
      expect(note).not.toBeNull()
    })

    it('throws MENTION_NOT_FOUND for a mention owned by a different user', async () => {
      const fastify = makeFakeFastify()
      const mention = await mentionService.create(fastify, USER_ID, { personId: PERSON_ID, entryType: 'note', entryId: NOTE_ID })

      await expect(mentionService.deleteMention(fastify, OTHER_USER_ID, mention.id)).rejects.toMatchObject({
        code: 'MENTION_NOT_FOUND',
        statusCode: 404,
      })
    })
  })
})
