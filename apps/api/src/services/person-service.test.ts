import { describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { NexusError } from '../lib/nexus-error.js'
import * as personService from './person-service.js'

const USER_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222'

interface FakePerson {
  id: string
  userId: string
  name: string
  photoUrl: string | null
  relationType: string | null
  note: string | null
  links: unknown
  createdAt: Date
  updatedAt: Date
}

interface FakeSyncOperation {
  userId: string
  idempotencyKey: string
  entityType: string
  entityId: string
  success: boolean
}

function makeFakeFastify(initialPeople: FakePerson[] = []): FastifyInstance {
  const people = new Map(initialPeople.map((p) => [p.id, p]))
  const syncOps = new Map<string, FakeSyncOperation>()
  let counter = 0

  return {
    prisma: {
      syncOperation: {
        findUnique: vi_findUnique(syncOps),
        create: vi_create(syncOps),
      },
      person: {
        create: async ({ data }: { data: Partial<FakePerson> & { userId: string; name: string } }) => {
          counter += 1
          const person: FakePerson = {
            id: `person-${counter}`,
            userId: data.userId,
            name: data.name,
            photoUrl: data.photoUrl ?? null,
            relationType: data.relationType ?? null,
            note: data.note ?? null,
            links: data.links ?? [],
            createdAt: new Date(2026, 0, counter),
            updatedAt: new Date(2026, 0, counter),
          }
          people.set(person.id, person)
          return { ...person }
        },
        findMany: async ({ where }: { where: { userId: string; name?: { contains: string } } }) => {
          let results = [...people.values()].filter((p) => p.userId === where.userId)
          if (where.name) {
            const term = where.name.contains.toLowerCase()
            results = results.filter((p) => p.name.toLowerCase().includes(term))
          }
          return results.sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ ...p }))
        },
        findFirst: async ({ where }: { where: { id: string; userId: string } }) => {
          const person = people.get(where.id)
          if (!person || person.userId !== where.userId) return null
          return { ...person }
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<FakePerson> }) => {
          const person = people.get(where.id)
          if (!person) throw new Error('not found')
          Object.assign(person, data, { updatedAt: new Date(2026, 1, 1) })
          return { ...person }
        },
        delete: async ({ where }: { where: { id: string } }) => {
          const person = people.get(where.id)
          people.delete(where.id)
          return person
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function vi_findUnique(syncOps: Map<string, FakeSyncOperation>): any {
  return async ({ where }: { where: { idempotencyKey: string } }) => syncOps.get(where.idempotencyKey) ?? null
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function vi_create(syncOps: Map<string, FakeSyncOperation>): any {
  return async ({ data }: { data: FakeSyncOperation }) => {
    if (syncOps.has(data.idempotencyKey)) {
      const err = new Error('Unique constraint failed') as Error & { code: string }
      err.code = 'P2002'
      throw err
    }
    syncOps.set(data.idempotencyKey, data)
    return data
  }
}

describe('person-service', () => {
  describe('create', () => {
    it('AC1: stores all fields, defaulting optional ones to null', async () => {
      const fastify = makeFakeFastify()
      const person = await personService.create(fastify, USER_ID, {
        name: 'Ada Lovelace',
        links: [{ type: 'email', value: 'ada@example.com' }],
      })

      expect(person.name).toBe('Ada Lovelace')
      expect(person.photoUrl).toBeNull()
      expect(person.relationType).toBeNull()
      expect(person.note).toBeNull()
      expect(person.links).toEqual([{ type: 'email', value: 'ada@example.com' }])
    })

    it('idempotencyKey: a repeated call with the same key returns the same person, not a duplicate', async () => {
      const fastify = makeFakeFastify()
      const idempotencyKey = '33333333-3333-4333-8333-333333333333'

      const first = await personService.create(fastify, USER_ID, { name: 'Grace Hopper', links: [], idempotencyKey })
      const second = await personService.create(fastify, USER_ID, { name: 'Someone else', links: [], idempotencyKey })

      expect(second.id).toBe(first.id)
      expect(second.name).toBe('Grace Hopper')

      const people = await personService.list(fastify, USER_ID, {})
      expect(people).toHaveLength(1)
    })
  })

  describe('list', () => {
    it('AC2: q filters by name, case-insensitively', async () => {
      const fastify = makeFakeFastify()
      await personService.create(fastify, USER_ID, { name: 'Alan Turing', links: [] })
      await personService.create(fastify, USER_ID, { name: 'Barbara Liskov', links: [] })

      const results = await personService.list(fastify, USER_ID, { q: 'alan' })
      expect(results).toHaveLength(1)
      expect(results[0]?.name).toBe('Alan Turing')
    })

    it('returns only the caller people', async () => {
      const fastify = makeFakeFastify()
      await personService.create(fastify, USER_ID, { name: 'Mine', links: [] })
      await personService.create(fastify, OTHER_USER_ID, { name: 'Not mine', links: [] })

      const results = await personService.list(fastify, USER_ID, {})
      expect(results).toHaveLength(1)
      expect(results[0]?.name).toBe('Mine')
    })
  })

  describe('get', () => {
    it('throws PERSON_NOT_FOUND for a person owned by a different user', async () => {
      const fastify = makeFakeFastify()
      const person = await personService.create(fastify, OTHER_USER_ID, { name: 'Not mine', links: [] })

      await expect(personService.get(fastify, USER_ID, person.id)).rejects.toThrow(NexusError)
      await expect(personService.get(fastify, USER_ID, person.id)).rejects.toMatchObject({
        code: 'PERSON_NOT_FOUND',
        statusCode: 404,
      })
    })
  })

  describe('update', () => {
    it('AC3: updates fields', async () => {
      const fastify = makeFakeFastify()
      const person = await personService.create(fastify, USER_ID, { name: 'Original', links: [] })

      const updated = await personService.update(fastify, USER_ID, person.id, {
        name: 'Updated',
        relationType: 'friend',
        links: [],
      })

      expect(updated.name).toBe('Updated')
      expect(updated.relationType).toBe('friend')
    })

    it('throws PERSON_NOT_FOUND for a person owned by a different user', async () => {
      const fastify = makeFakeFastify()
      const person = await personService.create(fastify, OTHER_USER_ID, { name: 'Not mine', links: [] })

      await expect(
        personService.update(fastify, USER_ID, person.id, { name: 'Hijack attempt', links: [] }),
      ).rejects.toMatchObject({ code: 'PERSON_NOT_FOUND', statusCode: 404 })
    })
  })

  describe('deletePerson', () => {
    it('AC3: removes the person', async () => {
      const fastify = makeFakeFastify()
      const person = await personService.create(fastify, USER_ID, { name: 'To delete', links: [] })

      await personService.deletePerson(fastify, USER_ID, person.id)

      await expect(personService.get(fastify, USER_ID, person.id)).rejects.toMatchObject({
        code: 'PERSON_NOT_FOUND',
      })
    })

    it('throws PERSON_NOT_FOUND for a person owned by a different user', async () => {
      const fastify = makeFakeFastify()
      const person = await personService.create(fastify, OTHER_USER_ID, { name: 'Not mine', links: [] })

      await expect(personService.deletePerson(fastify, USER_ID, person.id)).rejects.toMatchObject({
        code: 'PERSON_NOT_FOUND',
        statusCode: 404,
      })
    })
  })
})
