import type { FastifyInstance } from 'fastify'
import type { Task as PrismaTask } from '@prisma/client'
import type { ItemOrigin, Task } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import type { SaveTaskInput } from '../schemas/memoire-schema.js'

// Epic 17 (FR-34) — tasks and reminders.

const notFound = () => new NexusError('TASK_NOT_FOUND', 404, 'Task not found')
const DONE_LIMIT = 100

export function toApiTask(task: PrismaTask): Task {
  return {
    id: task.id,
    title: task.title,
    dueDate: task.dueDate ? task.dueDate.toISOString().slice(0, 10) : null,
    dueTime: task.dueTime,
    done: task.doneAt !== null,
    doneAt: task.doneAt?.toISOString() ?? null,
    origin: task.origin as ItemOrigin,
    sourceNoteId: task.sourceNoteId,
    battleId: task.battleId,
    position: task.position,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  }
}

// Epic 23: a task joins only one of Mel's own battles.
async function ownedBattle(
  fastify: FastifyInstance,
  userId: string,
  battleId: string | null | undefined,
): Promise<string | null> {
  if (!battleId) return null
  const battle = await fastify.prisma.battle.findFirst({
    where: { id: battleId, userId },
    select: { id: true },
  })
  if (!battle) throw new NexusError('BATTLE_NOT_FOUND', 404, 'Battle not found')
  return battle.id
}

export const dateOrNull = (value: string | null | undefined) =>
  value ? new Date(`${value}T00:00:00Z`) : null

export async function list(
  fastify: FastifyInstance,
  userId: string,
  status: 'open' | 'done',
): Promise<Task[]> {
  const tasks =
    status === 'open'
      ? await fastify.prisma.task.findMany({
          where: { userId, doneAt: null },
          orderBy: [
            { dueDate: { sort: 'asc', nulls: 'last' } },
            { dueTime: { sort: 'asc', nulls: 'first' } },
            { createdAt: 'desc' },
          ],
        })
      : await fastify.prisma.task.findMany({
          where: { userId, doneAt: { not: null } },
          orderBy: { doneAt: 'desc' },
          take: DONE_LIMIT,
        })
  return tasks.map(toApiTask)
}

export async function create(
  fastify: FastifyInstance,
  userId: string,
  body: SaveTaskInput,
): Promise<Task> {
  const task = await fastify.prisma.task.create({
    data: {
      userId,
      title: body.title,
      dueDate: dateOrNull(body.dueDate),
      dueTime: body.dueTime ?? null,
      doneAt: body.done ? new Date() : null,
      battleId: await ownedBattle(fastify, userId, body.battleId),
    },
  })
  return toApiTask(task)
}

export async function update(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  body: SaveTaskInput,
): Promise<Task> {
  const existing = await fastify.prisma.task.findFirst({ where: { id, userId } })
  if (!existing) {
    throw notFound()
  }
  // Checking off keeps the first doneAt; unchecking clears it.
  const doneAt =
    body.done === undefined ? existing.doneAt : body.done ? (existing.doneAt ?? new Date()) : null
  const result = await fastify.prisma.task.updateMany({
    where: { id, userId },
    data: {
      title: body.title,
      dueDate: dateOrNull(body.dueDate),
      dueTime: body.dueTime ?? null,
      doneAt,
      ...(body.battleId !== undefined && {
        battleId: await ownedBattle(fastify, userId, body.battleId),
      }),
    },
  })
  if (result.count === 0) {
    throw notFound()
  }
  return toApiTask((await fastify.prisma.task.findFirst({ where: { id, userId } }))!)
}

export async function remove(fastify: FastifyInstance, userId: string, id: string): Promise<void> {
  const result = await fastify.prisma.task.deleteMany({ where: { id, userId } })
  if (result.count === 0) {
    throw notFound()
  }
}
