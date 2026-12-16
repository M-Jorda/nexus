import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import {
  GENRE_COLORS,
  CHAPTER_ORIGINS,
  QUEST_KINDS,
  QUEST_MAX_GOALS,
  XP_PROOFS,
  XP_RINGS,
  effectiveFamiliarity,
  genreName,
} from '@nexus/types'
import type {
  WeeklyQuest,
  Chapter,
  JournalAnswer,
  Mention,
  Person,
  SnapshotBattle,
  SnapshotJobApplication,
  SyncSnapshot,
  SyncSnapshotTable,
  XpProof,
  XpRing,
} from '@nexus/types'
import type { SyncOperationInput } from '../schemas/sync-schema.js'
import { createHabitSchema } from '../schemas/habit-schema.js'
import { createCategorySchema } from '../schemas/event-schema.js'
import { saveRecipeSchema } from '../schemas/recipe-schema.js'
import { favoriteFoodSchema } from '../schemas/nutrition-schema.js'
import { listCategories } from './calendar-service.js'
import * as recipeService from './recipe-service.js'
import * as recipeDraftService from './recipe-draft-service.js'
import * as favoriteFoodService from './favorite-food-service.js'
import {
  addInterviewSchema,
  createFactSchema,
  saveApplicationSchema,
  saveCardSchema,
  savePlaceSchema,
  saveTaskSchema,
} from '../schemas/memoire-schema.js'
import { recordLearning } from './practice-service.js'
import { classifySoon, noteGenreFields, toApiGenre } from './note-genre-service.js'
import { createPersonSchema } from '../schemas/person-schema.js'
import { logWeightSchema } from '../schemas/weight-schema.js'
import { createMealEntrySchema } from '../schemas/nutrition-schema.js'
import { createEventSchema } from '../schemas/event-schema.js'
import { calendarData, toApiEvent } from './event-service.js'
import { toApiMealEntry } from './nutrition-service.js'
import { toApiRetreat } from './void-service.js'
import { Prisma } from '@prisma/client'
import { NexusError } from '../lib/nexus-error.js'
import { familiarityProgress } from './tech-learning-service.js'
import { parisDate } from '../lib/day-keys.js'
import { markAppAnswer } from '../lib/app-answer.js'
import { planFromExamen } from '../lib/examen-plan.js'
import { toApiWatchSession, watchDayFields } from './energy-service.js'
import { maintenanceQueue } from '../workers/queue-registry.js'
import * as placeService from './place-service.js'
import { toApiTask } from './task-service.js'
import { toApiFact } from './fact-service.js'
import { toApiCard } from './card-service.js'

// Epic 26 (local-first, 2026-09-30): the tables the phone owns and keeps in
// its own database. Same contract as the training rows (training-sync.ts):
// each local change is sent under a fresh idempotency key, deletes are real
// `delete` operations, a missing parent is PARENT_NOT_FOUND (retried: it may
// arrive later in the same run). The phone reads them back as a snapshot
// (GET /sync/snapshot): a row missing from it was deleted.
//
// `fastify` is the per-operation transaction client of
// sync-service.ts::processSyncBatch, under that entity's advisory lock.

export const GENERIC_ENTITY_TYPES = [
  'habit',
  'event_category',
  'event_completion',
  'recipe',
  'recipe_draft',
  'favorite_food',
  'task',
  'place',
  'fact',
  'card',
  'job_application',
  'job_interview',
  'battle',
  'examen_log',
  'practice_learning',
  'lesson_read',
  'person',
  'mention',
  'weight_log',
  'meal_entry',
  'event',
  'prune_keep',
  'energy_rating',
  'journal_entry',
  // Mel, 2026-10-12: Esprit's genres, edited on the phone too.
  'note_genre',
  // Story 31.1: the journey's ledger.
  'xp_event',
  // Story 31.4: the week's accepted quest.
  'weekly_quest',
  // Story 31.5: the week's chapter.
  'chapter',
] as const
export type GenericEntityType = (typeof GENERIC_ENTITY_TYPES)[number]

export function isGenericEntityType(entityType: string): entityType is GenericEntityType {
  return (GENERIC_ENTITY_TYPES as readonly string[]).includes(entityType)
}

// How far back habit logs and task completions are mirrored: enough for a
// streak and a year of calendar.
export const SNAPSHOT_DAYS = 400

function fail(code: 'FORBIDDEN' | 'PARENT_NOT_FOUND'): never {
  throw new Error(code)
}

function assertOwner(ownerId: string | null | undefined, userId: string): void {
  if (ownerId !== undefined && ownerId !== null && ownerId !== userId) {
    fail('FORBIDDEN')
  }
}

const dayKey = (date: Date) => date.toISOString().slice(0, 10)
const dayDate = (key: string) => new Date(`${key}T00:00:00.000Z`)
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const habitPayloadSchema = createHabitSchema.extend({
  archived: z.boolean().default(false),
  socle: z.boolean().default(false),
  socleRequired: z.boolean().default(true),
  autoRule: z.string().max(40).nullable().default(null),
  minimal: z.string().trim().max(200).nullable().default(null),
  // Mel, 2026-10-10: N times a week (absent from an older phone: as it is).
  timesPerWeek: z.number().int().min(1).max(6).nullable().optional(),
})

const categoryPayloadSchema = createCategorySchema.extend({
  position: z.number().int().min(0).default(0),
})

const completionPayloadSchema = z.object({ eventId: z.string().uuid(), date: dateSchema })

async function applyHabit(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.habit.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.habit.delete({ where: { id: op.entityId } })
    return
  }
  const { timesPerWeek, ...parsed } = habitPayloadSchema.parse(op.payload)
  const fields = { ...parsed, ...(timesPerWeek !== undefined && { timesPerWeek }) }
  await fastify.prisma.habit.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

async function applyCategory(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.eventCategory.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    // Its events keep existing, without a domain (onDelete: SetNull).
    if (existing) await fastify.prisma.eventCategory.delete({ where: { id: op.entityId } })
    return
  }
  const fields = categoryPayloadSchema.parse(op.payload)
  await fastify.prisma.eventCategory.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

// A completion is one (event, day): the server may know it under another id
// (checked on the server, or by an earlier sync), so both id and day match.
async function applyCompletion(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.eventCompletion.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  const parsed = completionPayloadSchema.safeParse(op.payload)
  if (op.operationType === 'delete') {
    await fastify.prisma.eventCompletion.deleteMany({
      where: {
        userId,
        OR: [
          { id: op.entityId },
          ...(parsed.success
            ? [{ eventId: parsed.data.eventId, date: dayDate(parsed.data.date) }]
            : []),
        ],
      },
    })
    return
  }
  if (!parsed.success) throw parsed.error
  const { eventId, date } = parsed.data
  const event = await fastify.prisma.event.findUnique({
    where: { id: eventId },
    select: { userId: true },
  })
  if (!event) fail('PARENT_NOT_FOUND')
  assertOwner(event.userId, userId)
  await fastify.prisma.eventCompletion.upsert({
    where: { eventId_date: { eventId, date: dayDate(date) } },
    create: { id: op.entityId, eventId, userId, date: dayDate(date) },
    update: {},
  })
}

// Story 26.2 — a recipe is one document: its ingredients are replaced as a
// whole; the later of the two "last used" dates is kept (logged offline).
const recipePayloadSchema = saveRecipeSchema.extend({
  lastUsedAt: z.string().datetime().optional(),
})

async function applyRecipe(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.recipe.findUnique({
    where: { id: op.entityId },
    select: { userId: true, lastUsedAt: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.recipe.delete({ where: { id: op.entityId } })
    return
  }
  const body = recipePayloadSchema.parse(op.payload)
  const sent = body.lastUsedAt ? new Date(body.lastUsedAt) : new Date()
  const lastUsedAt = existing && existing.lastUsedAt > sent ? existing.lastUsedAt : sent
  const fields = {
    name: body.name,
    portions: body.portions,
    favorite: body.favorite ?? false,
    lastUsedAt,
  }
  await fastify.prisma.recipe.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
  await fastify.prisma.recipeIngredient.deleteMany({ where: { recipeId: op.entityId } })
  await fastify.prisma.recipeIngredient.createMany({
    data: body.ingredients.map((ingredient, position) => ({
      ...ingredient,
      position,
      recipeId: op.entityId,
    })),
  })
}

// The AI writes drafts; the phone only discards them (or turns one into a
// recipe, which it sends as a recipe plus this delete).
async function applyRecipeDraft(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  if (op.operationType !== 'delete') fail('FORBIDDEN')
  await fastify.prisma.recipeDraft.deleteMany({ where: { id: op.entityId, userId } })
}

// One favorite per name, as favorite-food-service.ts::save.
async function applyFavoriteFood(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.favoriteFood.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  const parsed = favoriteFoodSchema.safeParse(op.payload)
  if (op.operationType === 'delete') {
    await fastify.prisma.favoriteFood.deleteMany({
      where: {
        userId,
        OR: [{ id: op.entityId }, ...(parsed.success ? [{ name: parsed.data.name }] : [])],
      },
    })
    return
  }
  if (!parsed.success) throw parsed.error
  const { name, source, servingLabel, servingGrams, ...values } = parsed.data
  const fields = {
    ...values,
    source: source ?? null,
    servingLabel: servingLabel ?? null,
    servingGrams: servingGrams ?? null,
  }
  await fastify.prisma.favoriteFood.upsert({
    where: { userId_name: { userId, name } },
    create: { id: op.entityId, userId, name, ...fields },
    update: fields,
  })
}

// Story 26.3 — Mémoire. A task keeps its first doneAt while checked (as
// task-service.ts::update); a battle it no longer can point at (deleted
// meanwhile) is unlinked, as the server's SetNull would have done.
async function applyTask(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.task.findUnique({
    where: { id: op.entityId },
    select: { userId: true, doneAt: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.task.delete({ where: { id: op.entityId } })
    return
  }
  const body = saveTaskSchema.parse(withoutLinks(op.payload, ['sourceNoteId']))
  const doneAt =
    body.done === undefined
      ? (existing?.doneAt ?? null)
      : body.done
        ? (existing?.doneAt ?? new Date())
        : null
  let battleId: string | null | undefined = body.battleId
  if (battleId) {
    const battle = await fastify.prisma.battle.findFirst({
      where: { id: battleId, userId },
      select: { id: true },
    })
    if (!battle) battleId = null
  }
  const fields = {
    title: body.title,
    dueDate: body.dueDate ? dayDate(body.dueDate) : null,
    dueTime: body.dueTime ?? null,
    doneAt,
    ...(battleId !== undefined && { battleId }),
    // The examen's plan, settled on the phone (absent = as it is).
    ...(body.origin !== undefined && { origin: body.origin }),
    // A project's steps in Mel's order (2026-10-10).
    ...(body.position !== undefined && { position: body.position }),
  }
  await fastify.prisma.task.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields, ...(await ownNoteLink(fastify, userId, op.payload)) },
    update: fields,
  })
}

// The form's schemas are strict: the links a row put back by « Annuler »
// carries (read apart, ownNoteLink) are taken out before they check it.
function withoutLinks(payload: unknown, keys: string[]): unknown {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return payload
  const rest = { ...(payload as Record<string, unknown>) }
  for (const key of keys) delete rest[key]
  return rest
}

// Mel, 2026-10-12 — a row deleted then put back by « Annuler » (the phone's
// copy, rebuilt under its own id) keeps the note it came from — only on a
// create, and only a note of this user's.
async function ownNoteLink(
  fastify: FastifyInstance,
  userId: string,
  payload: unknown,
): Promise<{ sourceNoteId?: string }> {
  const sourceNoteId = (payload as { sourceNoteId?: unknown } | null)?.sourceNoteId
  if (typeof sourceNoteId !== 'string' || !z.string().uuid().safeParse(sourceNoteId).success) return {}
  const note = await fastify.prisma.note.findFirst({ where: { id: sourceNoteId, userId }, select: { id: true } })
  return note ? { sourceNoteId } : {}
}

async function applyPlace(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.place.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    // Its facts go with it (onDelete: Cascade), as on the server.
    if (existing) await fastify.prisma.place.delete({ where: { id: op.entityId } })
    return
  }
  const fields = savePlaceSchema.parse(op.payload)
  await fastify.prisma.place.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

// Mel, 2026-10-12 — one of Esprit's genres, written on the phone too
// (accepted, renamed, recoloured, proposed by Gemini away from the PC). A
// name another genre already has gets « (2) » (a refused change would be
// sent again forever). Deleted: its notes go back to be filed again, as
// note-genre-service.ts::deleteGenre — a merge moved them first (the notes
// travel before the deletes).
const noteGenrePayloadSchema = z.object({
  name: z.string().trim().min(1).max(40),
  color: z.string(),
  description: z.string().max(300).default(''),
  status: z.enum(['proposed', 'active']),
})

async function applyNoteGenre(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.noteGenre.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (!existing) return
    await fastify.prisma.note.updateMany({
      where: { userId, genreId: op.entityId },
      data: { genreId: null, classifiedAt: null },
    })
    await fastify.prisma.noteGenre.delete({ where: { id: op.entityId } })
    await classifySoon()
    return
  }
  const body = noteGenrePayloadSchema.parse(op.payload)
  let name = genreName(body.name)
  const clash = await fastify.prisma.noteGenre.findFirst({
    where: { userId, id: { not: op.entityId }, name: { equals: name, mode: 'insensitive' } },
    select: { id: true },
  })
  if (clash) name = `${name.slice(0, 36)} (2)`
  const fields = {
    name,
    color: (GENRE_COLORS as readonly string[]).includes(body.color) ? body.color : 'slate',
    description: body.description,
    status: body.status,
  }
  await fastify.prisma.noteGenre.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
  // A genre now active: the notes waiting for one are filed soon.
  if (body.status === 'active') await classifySoon()
}

// A fact belongs to one person or one place (a missing one may still be on
// its way: PARENT_NOT_FOUND, retried). Only its text changes afterwards.
async function applyFact(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.fact.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.fact.delete({ where: { id: op.entityId } })
    return
  }
  const body = createFactSchema.parse(withoutLinks(op.payload, ['origin', 'sourceNoteId']))
  if (existing) {
    await fastify.prisma.fact.update({ where: { id: op.entityId }, data: { text: body.text } })
    return
  }
  const parent = body.personId
    ? await fastify.prisma.person.findUnique({
        where: { id: body.personId },
        select: { userId: true },
      })
    : await fastify.prisma.place.findUnique({
        where: { id: body.placeId! },
        select: { userId: true },
      })
  if (!parent) fail('PARENT_NOT_FOUND')
  assertOwner(parent.userId, userId)
  await fastify.prisma.fact.create({
    data: {
      id: op.entityId,
      userId,
      text: body.text,
      personId: body.personId ?? null,
      placeId: body.placeId ?? null,
      // Mel, 2026-10-12: put back by « Annuler », as the AI had filed it.
      ...((op.payload as { origin?: unknown } | null)?.origin === 'ai' && { origin: 'ai' }),
      ...(await ownNoteLink(fastify, userId, op.payload)),
    },
  })
}

// Only the form's fields: the links the AI set (socle, person) stay.
async function applyCard(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.card.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.card.delete({ where: { id: op.entityId } })
    return
  }
  const body = saveCardSchema.parse(op.payload)
  const fields = {
    kind: body.kind,
    title: body.title,
    body: body.body,
    problem: body.problem,
    fix: body.fix,
    project: body.project,
    context: body.context ?? null,
    ...(body.source !== undefined && { source: body.source }),
  }
  await fastify.prisma.card.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

// Story 26.4 — job applications; their interviews apart (the AI adds some),
// created or removed, an interview moving an "applied" one forward.
async function applyApplication(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.jobApplication.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.jobApplication.delete({ where: { id: op.entityId } })
    return
  }
  const body = saveApplicationSchema.parse(op.payload)
  const fields = {
    company: body.company,
    role: body.role,
    status: body.status,
    appliedAt: body.appliedAt ? dayDate(body.appliedAt) : null,
    notes: body.notes,
  }
  await fastify.prisma.jobApplication.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

const interviewPayloadSchema = addInterviewSchema.extend({ applicationId: z.string().uuid() })

async function applyInterview(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.jobInterview.findUnique({
    where: { id: op.entityId },
    select: { application: { select: { userId: true } } },
  })
  assertOwner(existing?.application.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.jobInterview.delete({ where: { id: op.entityId } })
    return
  }
  const body = interviewPayloadSchema.parse(op.payload)
  const application = await fastify.prisma.jobApplication.findUnique({
    where: { id: body.applicationId },
    select: { userId: true },
  })
  if (!application) fail('PARENT_NOT_FOUND')
  assertOwner(application.userId, userId)
  const fields = { date: body.date ? dayDate(body.date) : null, notes: body.notes }
  await fastify.prisma.jobInterview.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, applicationId: body.applicationId, ...fields },
    update: fields,
  })
  await fastify.prisma.jobApplication.updateMany({
    where: { id: body.applicationId, status: 'applied' },
    data: { status: 'interview' },
  })
}

// Epic 23 (Feu): a battle, its steps being tasks (sent after it).
const battlePayloadSchema = z.object({
  title: z.string().trim().min(1).max(200),
  deadline: dateSchema,
  status: z.enum(['active', 'won', 'abandoned']),
  finishedAt: z.string().datetime().nullable().optional(),
  // Mel, 2026-10-10 — Cap: absent from an older phone, left as it is.
  why: z.string().trim().max(300).nullable().optional(),
  reward: z.string().trim().max(200).nullable().optional(),
})

async function applyBattle(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.battle.findUnique({
    where: { id: op.entityId },
    select: { userId: true, finishedAt: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.battle.delete({ where: { id: op.entityId } })
    return
  }
  const body = battlePayloadSchema.parse(op.payload)
  const finishedAt =
    body.status === 'active'
      ? null
      : (existing?.finishedAt ?? (body.finishedAt ? new Date(body.finishedAt) : new Date()))
  const fields = {
    title: body.title,
    deadline: dayDate(body.deadline),
    status: body.status,
    finishedAt,
    ...(body.why !== undefined && { why: body.why || null }),
    ...(body.reward !== undefined && { reward: body.reward || null }),
  }
  await fastify.prisma.battle.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

// The evening examen of a day (the phone's), one per day: its note may still
// be on its way (PARENT_NOT_FOUND, retried).
const examenPayloadSchema = z.object({ date: dateSchema, noteId: z.string().uuid() })

async function applyExamen(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  if (op.operationType === 'delete') {
    await fastify.prisma.examenLog.deleteMany({ where: { id: op.entityId, userId } })
    return
  }
  const body = examenPayloadSchema.parse(op.payload)
  const note = await fastify.prisma.note.findUnique({
    where: { id: body.noteId },
    select: { userId: true },
  })
  if (!note) fail('PARENT_NOT_FOUND')
  assertOwner(note.userId, userId)
  await fastify.prisma.examenLog.upsert({
    where: { userId_date: { userId, date: dayDate(body.date) } },
    create: { id: op.entityId, userId, date: dayDate(body.date), noteId: body.noteId },
    update: { noteId: body.noteId },
  })
  // Its note already sorted: tomorrow's tasks become its plan now.
  await planFromExamen(fastify.prisma, userId, body.noteId)
  await markAppAnswer(fastify.prisma, userId, body.noteId)
}

// Eau: a learning dictated from a socle — filed as practice-service.ts does
// (linked now if its note is sorted, else when the sort runs). A note or a
// socle not there yet is retried.
const learningPayloadSchema = z.object({ habitId: z.string().uuid(), noteId: z.string().uuid() })

async function applyLearning(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  if (op.operationType === 'delete') return
  const body = learningPayloadSchema.parse(op.payload)
  try {
    await recordLearning(fastify, userId, body.habitId, body.noteId)
  } catch (err) {
    if (
      err instanceof NexusError &&
      (err.code === 'NOTE_NOT_FOUND' || err.code === 'HABIT_NOT_FOUND')
    ) {
      fail('PARENT_NOT_FOUND')
    }
    throw err
  }
}

// Story 26.5: a lesson read away from the PC — its concept moves on as
// tech-learning-service.ts::markRead does (the first read time is kept).
// Written here on the sync's transaction client, which has no $transaction
// of its own for markRead's batch.
// Mel, 2026-09-30 — with the evening tag and QCM score (older phones send
// neither): the tag moves the concept (tech-learning-service.ts::
// familiarityProgress), and "known" brings a new concept at once.
const lessonReadPayloadSchema = z.object({
  lessonId: z.string().uuid(),
  familiarity: z.enum(['known', 'some', 'new']).optional(),
  eveningRight: z.number().int().min(0).max(10).optional(),
  eveningTotal: z.number().int().min(0).max(10).optional(),
})

// Queued a little later: the job reads the tag this sync is writing.
const REPLACEMENT_DELAY_MS = 5_000

async function applyLessonRead(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  if (op.operationType === 'delete') return
  const body = lessonReadPayloadSchema.parse(op.payload)
  const lesson = await fastify.prisma.techLesson.findFirst({ where: { id: body.lessonId, userId } })
  // Another user's lesson, or one gone: nothing to record.
  if (!lesson) return
  const score =
    body.eveningRight !== undefined && body.eveningTotal !== undefined
      ? { eveningRight: body.eveningRight, eveningTotal: body.eveningTotal }
      : {}
  // Mel, 2026-10-05 — a "known" the QCM contradicts reads as "some" (the
  // phone already sends it so; an older one may not).
  const familiarity = body.familiarity
    ? effectiveFamiliarity(
        body.familiarity,
        body.eveningRight !== undefined && body.eveningTotal !== undefined
          ? { right: body.eveningRight, total: body.eveningTotal }
          : null,
      )
    : undefined
  await fastify.prisma.techLesson.update({
    where: { id: body.lessonId },
    data: {
      readAt: lesson.readAt ?? new Date(),
      ...(familiarity ? { familiarity } : {}),
      ...score,
    },
  })
  const moved = familiarity ? familiarityProgress(familiarity, parisDate(new Date())) : null
  const tagged = moved ? { stage: moved.stage, nextReviewAt: dayDate(moved.nextReviewAt) } : {}
  await fastify.prisma.techConceptProgress.upsert({
    where: { userId_conceptId: { userId, conceptId: lesson.conceptId } },
    create: { userId, conceptId: lesson.conceptId, level: lesson.level, ...tagged },
    update: { level: lesson.level, ...tagged },
  })
  if (familiarity === 'known') {
    await maintenanceQueue
      .add(
        'learning-lesson',
        { userId, after: lesson.id },
        {
          jobId: `learning-lesson-after-${lesson.id}`,
          delay: REPLACEMENT_DELAY_MS,
          attempts: 3,
          backoff: { type: 'fixed', delay: 5_000 },
          removeOnComplete: true,
          removeOnFail: 50,
        },
      )
      .catch((err: unknown) =>
        fastify.log.warn({ err }, 'learning: could not queue the next lesson'),
      )
  }
}

// Story 26.6 — people, mentions and weigh-ins, read from the phone now.
// A person's birthday is kept when absent (older phones don't send it).
async function applyPerson(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.person.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    // Its mentions and facts go with it (onDelete: Cascade).
    if (existing) await fastify.prisma.person.delete({ where: { id: op.entityId } })
    return
  }
  const body = createPersonSchema.parse(op.payload)
  const fields = {
    name: body.name,
    photoUrl: body.photoUrl ?? null,
    relationType: body.relationType ?? null,
    note: body.note ?? null,
    links: body.links as unknown as Prisma.InputJsonValue,
    ...(body.birthday !== undefined && { birthday: body.birthday }),
  }
  await fastify.prisma.person.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

const mentionPayloadSchema = z.object({
  personId: z.string().uuid(),
  entryType: z.enum(['note', 'dream', 'event']),
  entryId: z.string().uuid(),
})

// Both ends must exist (a note not synced yet is PARENT_NOT_FOUND, retried)
// and be the user's; the same link twice is a no-op — checked first, as a
// failed insert would abort the sync's transaction.
async function applyMention(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.mention.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.mention.delete({ where: { id: op.entityId } })
    return
  }
  if (existing) return
  const body = mentionPayloadSchema.parse(op.payload)
  const person = await fastify.prisma.person.findUnique({
    where: { id: body.personId },
    select: { userId: true },
  })
  const entry = await (body.entryType === 'note'
    ? fastify.prisma.note.findUnique({ where: { id: body.entryId }, select: { userId: true } })
    : body.entryType === 'dream'
      ? fastify.prisma.dream.findUnique({ where: { id: body.entryId }, select: { userId: true } })
      : fastify.prisma.event.findUnique({ where: { id: body.entryId }, select: { userId: true } }))
  if (!person || !entry) fail('PARENT_NOT_FOUND')
  assertOwner(person.userId, userId)
  assertOwner(entry.userId, userId)
  const duplicate = await fastify.prisma.mention.findUnique({
    where: {
      personId_entryType_entryId: {
        personId: body.personId,
        entryType: body.entryType,
        entryId: body.entryId,
      },
    },
    select: { id: true },
  })
  if (duplicate) return
  await fastify.prisma.mention.create({
    data: {
      id: op.entityId,
      personId: body.personId,
      userId,
      entryType: body.entryType,
      entryId: body.entryId,
    },
  })
}

// A weigh-in is its own row (not one per day). Deleting one from the scale
// hides it instead (weight-service.ts::deleteLog): the next Health Connect
// push would bring it back.
async function applyWeightLog(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.weightLog.findUnique({
    where: { id: op.entityId },
    select: { userId: true, source: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (!existing) return
    if (existing.source === 'healthconnect') {
      await fastify.prisma.weightLog.update({
        where: { id: op.entityId },
        data: { source: 'dismissed' },
      })
    } else {
      await fastify.prisma.weightLog.delete({ where: { id: op.entityId } })
    }
    return
  }
  const body = logWeightSchema.parse(op.payload)
  const fields = {
    date: dayDate(body.date),
    weightKg: body.weightKg,
    ...(body.waistCm !== undefined && { waistCm: body.waistCm }),
  }
  await fastify.prisma.weightLog.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

// Mel, 2026-10-04 — the evening's felt energy: one per day (a second one for
// the same day replaces it).
const energyRatingSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rating: z.number().int().min(1).max(5),
  forecast: z.number().min(1).max(5).nullable().optional(),
})

async function applyEnergyRating(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.energyRating.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.energyRating.delete({ where: { id: op.entityId } })
    return
  }
  const body = energyRatingSchema.parse(op.payload)
  const date = dayDate(body.date)
  await fastify.prisma.energyRating.deleteMany({
    where: { userId, date, id: { not: op.entityId } },
  })
  const fields = { date, rating: body.rating, forecast: body.forecast ?? null }
  await fastify.prisma.energyRating.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

// Story 31.1 — the journey's ledger: one row per action (source, sourceId). A
// second phone that earned the same action under another id replaces the
// first row instead of doubling it.
const xpEventSchema = z.object({
  day: dateSchema,
  ring: z.enum(XP_RINGS),
  source: z.string().trim().min(1).max(40),
  sourceId: z.string().trim().min(1).max(100),
  amount: z.number().int().min(0).max(100_000),
  proof: z.enum(XP_PROOFS),
  rulesVersion: z.number().int().min(1),
  legacy: z.boolean().default(false),
  bonusPct: z.number().int().min(0).max(100).default(0),
})

const xpEventKeySchema = z.object({
  source: z.string().trim().min(1).max(40),
  sourceId: z.string().trim().min(1).max(100),
})

async function applyXpEvent(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.xpEvent.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.xpEvent.delete({ where: { id: op.entityId } })
    // The action is what is deleted: the row another phone wrote for it goes
    // too — unless that row was written after this deletion was made (the
    // action ticked again, under a new id, pushed in the same batch). An older
    // client sends {} (parsed leniently: then only the id).
    const key = xpEventKeySchema.safeParse(op.payload)
    if (key.success) {
      await fastify.prisma.xpEvent.deleteMany({
        where: {
          userId,
          source: key.data.source,
          sourceId: key.data.sourceId,
          updatedAt: { lte: new Date(op.clientTimestamp) },
        },
      })
    }
    return
  }
  const body = xpEventSchema.parse(op.payload)
  if (body.source === 'quest') {
    // Story 31.4: a granted quest bonus is never lowered (a stale or second phone
    // computing a smaller one): the row with the larger amount stays.
    const granted = await fastify.prisma.xpEvent.findFirst({
      where: { userId, source: 'quest', sourceId: body.sourceId, amount: { gt: body.amount } },
      select: { id: true },
    })
    if (granted) return
  }
  await fastify.prisma.xpEvent.deleteMany({
    where: { userId, source: body.source, sourceId: body.sourceId, id: { not: op.entityId } },
  })
  const fields = {
    day: dayDate(body.day),
    ring: body.ring,
    source: body.source,
    sourceId: body.sourceId,
    amount: body.amount,
    proof: body.proof,
    rulesVersion: body.rulesVersion,
    legacy: body.legacy,
    bonusPct: body.bonusPct,
  }
  await fastify.prisma.xpEvent.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

// Story 31.4 — the quest Mel accepted for one week: one per (user, Monday). A
// second id for the same week (another phone) replaces the first; a quest that
// is already resolved never goes back to open (a stale phone pushing it late).
const weeklyQuestSchema = z.object({
  weekStart: dateSchema.refine((day) => dayDate(day).getUTCDay() === 1, 'weekStart must be a Monday'),
  goals: z
    .array(
      z.object({
        kind: z.enum(QUEST_KINDS),
        target: z.number().int().min(1).max(7),
        ring: z.enum(XP_RINGS),
        ref: z.string().trim().min(1).max(100).optional(),
      }),
    )
    .min(1)
    .max(QUEST_MAX_GOALS),
  status: z.enum(['open', 'done', 'failed']),
  bonusXp: z.number().int().min(0).max(1000).default(0),
  resolvedAt: z.string().datetime().nullable().default(null),
})

async function applyWeeklyQuest(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.weeklyQuest.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.weeklyQuest.delete({ where: { id: op.entityId } })
    return
  }
  const body = weeklyQuestSchema.parse(op.payload)
  const week = dayDate(body.weekStart)
  const sameWeek = await fastify.prisma.weeklyQuest.findFirst({
    where: { userId, weekStart: week, id: { not: op.entityId } },
    select: { id: true, status: true, bonusXp: true },
  })
  if (sameWeek && sameWeek.status !== 'open') {
    // A resolved week is never put back to open, and another phone's resolved
    // copy never replaces one that paid more (the largest bonus is kept).
    if (body.status === 'open' || body.bonusXp < sameWeek.bonusXp) return
  }
  await fastify.prisma.weeklyQuest.deleteMany({
    where: { userId, weekStart: week, id: { not: op.entityId } },
  })
  const fields = {
    weekStart: week,
    goals: body.goals as unknown as Prisma.InputJsonValue,
    status: body.status,
    bonusXp: body.bonusXp,
    resolvedAt: body.resolvedAt ? new Date(body.resolvedAt) : null,
  }
  await fastify.prisma.weeklyQuest.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

// Story 31.5 — the weekly chapter: one per (user, Monday), written once and never
// rewritten. A second id for a week that already has a chapter (another phone
// that wrote its own) is ignored: the first one stays.
const chapterSchema = z.object({
  weekStart: dateSchema.refine((day) => dayDate(day).getUTCDay() === 1, 'weekStart must be a Monday'),
  text: z.string().trim().min(1).max(2000),
  origin: z.enum(CHAPTER_ORIGINS),
  regionId: z.string().trim().min(1).max(50),
  facts: z.record(z.unknown()).default({}),
})

async function applyChapter(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.chapter.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.chapter.delete({ where: { id: op.entityId } })
    return
  }
  const body = chapterSchema.parse(op.payload)
  const week = dayDate(body.weekStart)
  const sameWeek = await fastify.prisma.chapter.findFirst({
    where: { userId, weekStart: week, id: { not: op.entityId } },
    select: { id: true },
  })
  if (sameWeek) return
  const fields = {
    weekStart: week,
    text: body.text,
    origin: body.origin,
    regionId: body.regionId,
    facts: body.facts as unknown as Prisma.InputJsonValue,
  }
  await fastify.prisma.chapter.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

// Mel, 2026-10-06 — the journal: one page a day (a second one for the same
// day replaces it).
const journalEntrySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mood: z.number().int().min(1).max(5).nullable().optional(),
  answers: z
    .array(z.object({ question: z.string().trim().min(1).max(500), answer: z.string().max(20_000) }))
    .max(20)
    .nullable()
    .optional(),
  content: z.string().max(100_000).optional(),
})

async function applyJournalEntry(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.journalEntry.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.journalEntry.delete({ where: { id: op.entityId } })
    return
  }
  const body = journalEntrySchema.parse(op.payload)
  const date = dayDate(body.date)
  await fastify.prisma.journalEntry.deleteMany({
    where: { userId, date, id: { not: op.entityId } },
  })
  const fields = {
    date,
    mood: body.mood ?? null,
    answers: body.answers ?? Prisma.DbNull,
    content: body.content ?? '',
  }
  await fastify.prisma.journalEntry.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

// Story 26.6 — meals and calendar events, moved from sync-service.ts with
// their deletes (no side effect outside the transaction: replayable).
async function applyMealEntry(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.mealEntry.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    if (existing) await fastify.prisma.mealEntry.delete({ where: { id: op.entityId } })
    return
  }
  const body = createMealEntrySchema.parse(op.payload)
  const fields = {
    date: dayDate(body.date),
    mealType: body.mealType,
    food: body.food,
    calories: body.calories,
    protein: body.protein,
    carbs: body.carbs,
    fat: body.fat,
    quantity: body.quantity,
    unit: body.unit,
    // Only when sent: an older phone never clears it.
    ...(body.estimated !== undefined ? { estimated: body.estimated } : {}),
    ...(body.time !== undefined ? { time: body.time } : {}),
  }
  await fastify.prisma.mealEntry.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

async function applyEvent(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  const existing = await fastify.prisma.event.findUnique({
    where: { id: op.entityId },
    select: { userId: true },
  })
  assertOwner(existing?.userId, userId)
  if (op.operationType === 'delete') {
    // Its checked occurrences go with it (onDelete: Cascade).
    if (existing) await fastify.prisma.event.delete({ where: { id: op.entityId } })
    return
  }
  const body = createEventSchema.parse(op.payload)
  const fields = {
    title: body.title,
    date: dayDate(body.date),
    startTime: body.startTime ?? null,
    endTime: body.endTime ?? null,
    description: body.description ?? null,
    // Same defaults as POST /events (event-service.ts::create).
    allDay: body.allDay ?? !body.startTime,
    ...calendarData(body),
    ...(body.kind === 'workout' && body.autoRule === undefined && { autoRule: 'workout' }),
  }
  // A domain deleted while this sat in the offline queue: kept without one
  // rather than failing the sync forever.
  if (fields.categoryId) {
    const category = await fastify.prisma.eventCategory.findFirst({
      where: { id: fields.categoryId, userId },
      select: { id: true },
    })
    if (!category) fields.categoryId = null
  }
  await fastify.prisma.event.upsert({
    where: { id: op.entityId },
    create: { id: op.entityId, userId, ...fields },
    update: fields,
  })
}

// Story 27.3: a socle or task of the Vide's list kept for a while (one per
// item, as void-service.ts::prune's keep); the item must be the user's.
const pruneKeepPayloadSchema = z.object({
  entityType: z.enum(['socle', 'task']),
  entityId: z.string().uuid(),
  until: z.string().datetime(),
})

async function applyPruneKeep(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  if (op.operationType === 'delete') {
    await fastify.prisma.pruneKeep.deleteMany({ where: { id: op.entityId, userId } })
    return
  }
  const body = pruneKeepPayloadSchema.parse(op.payload)
  const owner =
    body.entityType === 'socle'
      ? await fastify.prisma.habit.findUnique({
          where: { id: body.entityId },
          select: { userId: true },
        })
      : await fastify.prisma.task.findUnique({
          where: { id: body.entityId },
          select: { userId: true },
        })
  if (!owner) fail('PARENT_NOT_FOUND')
  assertOwner(owner.userId, userId)
  const until = new Date(body.until)
  await fastify.prisma.pruneKeep.upsert({
    where: {
      userId_entityType_entityId: { userId, entityType: body.entityType, entityId: body.entityId },
    },
    create: {
      id: op.entityId,
      userId,
      entityType: body.entityType,
      entityId: body.entityId,
      until,
    },
    update: { until },
  })
}

export async function applyGenericOperation(
  fastify: FastifyInstance,
  userId: string,
  op: SyncOperationInput,
): Promise<void> {
  switch (op.entityType) {
    case 'habit':
      return applyHabit(fastify, userId, op)
    case 'event_category':
      return applyCategory(fastify, userId, op)
    case 'event_completion':
      return applyCompletion(fastify, userId, op)
    case 'recipe':
      return applyRecipe(fastify, userId, op)
    case 'recipe_draft':
      return applyRecipeDraft(fastify, userId, op)
    case 'favorite_food':
      return applyFavoriteFood(fastify, userId, op)
    case 'task':
      return applyTask(fastify, userId, op)
    case 'place':
      return applyPlace(fastify, userId, op)
    case 'fact':
      return applyFact(fastify, userId, op)
    case 'card':
      return applyCard(fastify, userId, op)
    case 'job_application':
      return applyApplication(fastify, userId, op)
    case 'job_interview':
      return applyInterview(fastify, userId, op)
    case 'battle':
      return applyBattle(fastify, userId, op)
    case 'examen_log':
      return applyExamen(fastify, userId, op)
    case 'practice_learning':
      return applyLearning(fastify, userId, op)
    case 'lesson_read':
      return applyLessonRead(fastify, userId, op)
    case 'person':
      return applyPerson(fastify, userId, op)
    case 'mention':
      return applyMention(fastify, userId, op)
    case 'weight_log':
      return applyWeightLog(fastify, userId, op)
    case 'meal_entry':
      return applyMealEntry(fastify, userId, op)
    case 'event':
      return applyEvent(fastify, userId, op)
    case 'prune_keep':
      return applyPruneKeep(fastify, userId, op)
    case 'energy_rating':
      return applyEnergyRating(fastify, userId, op)
    case 'journal_entry':
      return applyJournalEntry(fastify, userId, op)
    case 'note_genre':
      return applyNoteGenre(fastify, userId, op)
    case 'xp_event':
      return applyXpEvent(fastify, userId, op)
    case 'weekly_quest':
      return applyWeeklyQuest(fastify, userId, op)
    case 'chapter':
      return applyChapter(fastify, userId, op)
    default:
      throw new Error(`not a generic entity: ${op.entityType}`)
  }
}

// The user's rows of the requested tables, as the phone stores them.
export async function buildSnapshot(
  fastify: FastifyInstance,
  userId: string,
  tables: readonly SyncSnapshotTable[],
  now = new Date(),
): Promise<SyncSnapshot> {
  const since = new Date(now.getTime() - SNAPSHOT_DAYS * 86_400_000)
  const snapshot: SyncSnapshot = { generatedAt: now.toISOString() }
  for (const table of new Set(tables)) {
    switch (table) {
      case 'habit':
        snapshot.habit = (await fastify.prisma.habit.findMany({ where: { userId } })).map(
          (habit) => ({
            id: habit.id,
            name: habit.name,
            icon: habit.icon,
            colour: habit.colour,
            frequency: habit.frequency,
            archived: habit.archived,
            socle: habit.socle,
            socleRequired: habit.socleRequired,
            autoRule: habit.autoRule,
            minimal: habit.minimal,
            timesPerWeek: habit.timesPerWeek,
            createdAt: habit.createdAt.toISOString(),
            updatedAt: habit.updatedAt.toISOString(),
          }),
        )
        break
      case 'habit_log':
        snapshot.habit_log = (
          await fastify.prisma.habitLog.findMany({ where: { userId, date: { gte: since } } })
        ).map((log) => ({
          id: log.id,
          habitId: log.habitId,
          date: dayKey(log.date),
          completed: log.completed,
          createdAt: log.createdAt.toISOString(),
        }))
        break
      case 'event_category':
        // Seeds the default domains on first read, as the calendar does.
        snapshot.event_category = (await listCategories(fastify, userId)).map((category) => ({
          ...category,
        }))
        break
      case 'event_completion':
        snapshot.event_completion = (
          await fastify.prisma.eventCompletion.findMany({ where: { userId, date: { gte: since } } })
        ).map((completion) => ({
          id: completion.id,
          eventId: completion.eventId,
          date: dayKey(completion.date),
          createdAt: completion.createdAt.toISOString(),
        }))
        break
      case 'recipe':
        // The list purges the recipes past their 10 days, as the screen did.
        snapshot.recipe = (await recipeService.list(fastify, userId, now)).map((recipe) => ({
          id: recipe.id,
          name: recipe.name,
          portions: recipe.portions,
          favorite: recipe.favorite,
          lastUsedAt: recipe.lastUsedAt,
          ingredients: recipe.ingredients,
        }))
        break
      case 'recipe_draft':
        snapshot.recipe_draft = await recipeDraftService.list(fastify, userId)
        break
      case 'favorite_food':
        snapshot.favorite_food = await favoriteFoodService.list(fastify, userId)
        break
      case 'task':
        // Open ones, and those done within the window.
        snapshot.task = (
          await fastify.prisma.task.findMany({
            where: { userId, OR: [{ doneAt: null }, { doneAt: { gte: since } }] },
          })
        ).map(toApiTask)
        break
      case 'place':
        snapshot.place = await placeService.list(fastify, userId)
        break
      case 'fact':
        snapshot.fact = (await fastify.prisma.fact.findMany({ where: { userId } })).map(toApiFact)
        break
      case 'card':
        snapshot.card = (await fastify.prisma.card.findMany({ where: { userId } })).map((card) => ({
          ...toApiCard(card),
          applicationId: card.applicationId,
        }))
        break
      case 'job_application':
        snapshot.job_application = (
          await fastify.prisma.jobApplication.findMany({ where: { userId } })
        ).map((application) => ({
          id: application.id,
          company: application.company,
          role: application.role,
          status: application.status as SnapshotJobApplication['status'],
          appliedAt: application.appliedAt ? dayKey(application.appliedAt) : null,
          notes: application.notes,
          origin: application.origin as SnapshotJobApplication['origin'],
          sourceNoteId: application.sourceNoteId,
          createdAt: application.createdAt.toISOString(),
          updatedAt: application.updatedAt.toISOString(),
        }))
        break
      case 'job_interview':
        snapshot.job_interview = (
          await fastify.prisma.jobInterview.findMany({ where: { application: { userId } } })
        ).map((interview) => ({
          id: interview.id,
          applicationId: interview.applicationId,
          date: interview.date ? dayKey(interview.date) : null,
          notes: interview.notes,
          sourceNoteId: interview.sourceNoteId,
          createdAt: interview.createdAt.toISOString(),
        }))
        break
      case 'battle':
        snapshot.battle = (
          await fastify.prisma.battle.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
            take: 24,
          })
        ).map((battle) => ({
          id: battle.id,
          title: battle.title,
          deadline: dayKey(battle.deadline),
          status: battle.status as SnapshotBattle['status'],
          why: battle.why,
          reward: battle.reward,
          createdAt: battle.createdAt.toISOString(),
          updatedAt: battle.updatedAt.toISOString(),
          finishedAt: battle.finishedAt?.toISOString() ?? null,
        }))
        break
      case 'examen_log':
        snapshot.examen_log = (
          await fastify.prisma.examenLog.findMany({ where: { userId, date: { gte: since } } })
        ).map((log) => ({
          id: log.id,
          date: dayKey(log.date),
          noteId: log.noteId,
          createdAt: log.createdAt.toISOString(),
        }))
        break
      case 'practice_learning':
        snapshot.practice_learning = []
        break
      case 'lesson_read':
        snapshot.lesson_read = []
        break
      case 'person':
        snapshot.person = (await fastify.prisma.person.findMany({ where: { userId } })).map(
          (person) => ({
            id: person.id,
            userId: person.userId,
            name: person.name,
            photoUrl: person.photoUrl,
            relationType: person.relationType,
            note: person.note,
            links: (Array.isArray(person.links) ? person.links : []) as unknown as Person['links'],
            birthday: person.birthday,
            createdAt: person.createdAt.toISOString(),
            updatedAt: person.updatedAt.toISOString(),
          }),
        )
        break
      case 'mention':
        snapshot.mention = (await fastify.prisma.mention.findMany({ where: { userId } })).map(
          (mention) => ({
            id: mention.id,
            personId: mention.personId,
            userId: mention.userId,
            entryType: mention.entryType as Mention['entryType'],
            entryId: mention.entryId,
            createdAt: mention.createdAt.toISOString(),
          }),
        )
        break
      case 'weight_log':
        // The scale's weigh-ins Mel dismissed stay hidden.
        snapshot.weight_log = (
          await fastify.prisma.weightLog.findMany({
            where: { userId, source: { not: 'dismissed' } },
          })
        ).map((log) => ({
          id: log.id,
          userId: log.userId,
          date: dayKey(log.date),
          weightKg: log.weightKg,
          waistCm: log.waistCm,
          createdAt: log.createdAt.toISOString(),
        }))
        break
      case 'note':
        // Without the embeddings (the PC's search).
        snapshot.note = (
          await fastify.prisma.note.findMany({
            where: { userId },
            select: {
              id: true,
              content: true,
              tags: true,
              language: true,
              pendingTranscription: true,
              sortedAt: true,
              genreId: true,
              importance: true,
              classifiedAt: true,
              genreProposal: true,
              archivedAt: true,
              sourceIds: true,
              createdAt: true,
              updatedAt: true,
            },
          })
        ).map((note) => ({
          ...note,
          ...noteGenreFields(note),
          userId,
          sortedAt: note.sortedAt?.toISOString() ?? null,
          archivedAt: note.archivedAt?.toISOString() ?? null,
          createdAt: note.createdAt.toISOString(),
          updatedAt: note.updatedAt.toISOString(),
        }))
        break
      case 'meal_entry':
        snapshot.meal_entry = (
          await fastify.prisma.mealEntry.findMany({ where: { userId, date: { gte: since } } })
        ).map(toApiMealEntry)
        break
      case 'event':
        snapshot.event = (await fastify.prisma.event.findMany({ where: { userId } })).map(
          toApiEvent,
        )
        break
      case 'prune_keep':
        snapshot.prune_keep = (
          await fastify.prisma.pruneKeep.findMany({ where: { userId, until: { gt: now } } })
        ).map((keep) => ({
          id: keep.id,
          entityType: keep.entityType as 'socle' | 'task',
          entityId: keep.entityId,
          until: keep.until.toISOString(),
        }))
        break
      case 'energy_rating':
        snapshot.energy_rating = (
          await fastify.prisma.energyRating.findMany({ where: { userId, date: { gte: since } } })
        ).map((row) => ({
          id: row.id,
          date: dayKey(row.date),
          rating: row.rating,
          forecast: row.forecast,
          updatedAt: row.updatedAt.toISOString(),
        }))
        break
      // Mel, 2026-10-06: the journal, for a new phone.
      case 'journal_entry':
        snapshot.journal_entry = (
          await fastify.prisma.journalEntry.findMany({ where: { userId, date: { gte: since } } })
        ).map((row) => ({
          id: row.id,
          date: dayKey(row.date),
          mood: row.mood,
          answers: (row.answers as JournalAnswer[] | null) ?? null,
          content: row.content,
          updatedAt: row.updatedAt.toISOString(),
        }))
        break
      // Story 31.1: the journey's ledger, all of it (the Héritage is old).
      case 'xp_event':
        snapshot.xp_event = (await fastify.prisma.xpEvent.findMany({ where: { userId } })).map((row) => ({
          id: row.id,
          day: dayKey(row.day),
          ring: row.ring as XpRing,
          source: row.source,
          sourceId: row.sourceId,
          amount: row.amount,
          proof: row.proof as XpProof,
          rulesVersion: row.rulesVersion,
          legacy: row.legacy,
          bonusPct: row.bonusPct,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        }))
        break
      // Story 31.4: the weeks' accepted quests.
      case 'weekly_quest':
        snapshot.weekly_quest = (await fastify.prisma.weeklyQuest.findMany({ where: { userId } })).map((row) => ({
          id: row.id,
          weekStart: dayKey(row.weekStart),
          goals: row.goals as unknown as WeeklyQuest['goals'],
          status: row.status as WeeklyQuest['status'],
          bonusXp: row.bonusXp,
          resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        }))
        break
      // Story 31.5: the journal of chapters.
      case 'chapter':
        snapshot.chapter = (await fastify.prisma.chapter.findMany({ where: { userId } })).map((row) => ({
          id: row.id,
          weekStart: dayKey(row.weekStart),
          text: row.text,
          origin: row.origin as Chapter['origin'],
          regionId: row.regionId,
          facts: row.facts as unknown as Chapter['facts'],
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        }))
        break
      // Mel, 2026-10-05: Esprit's genres (the AI and Mel write them on the PC).
      case 'note_genre':
        snapshot.note_genre = (await fastify.prisma.noteGenre.findMany({ where: { userId } })).map(toApiGenre)
        break
      case 'retreat':
        snapshot.retreat = (await fastify.prisma.retreat.findMany({ where: { userId } })).map(
          toApiRetreat,
        )
        break
      case 'daily_activity':
        snapshot.daily_activity = (
          await fastify.prisma.dailyActivity.findMany({ where: { userId, date: { gte: since } } })
        ).map((row) => ({
          id: row.id,
          date: dayKey(row.date),
          steps: row.steps,
          activeKcal: row.activeKcal,
          totalKcal: row.totalKcal,
          restingHeartRate: row.restingHeartRate,
          sleepMinutes: row.sleepMinutes,
          ...watchDayFields(row),
          updatedAt: row.updatedAt.toISOString(),
        }))
        break
      // Mel, 2026-09-30 — the watch's own workouts, for a new phone.
      case 'watch_session':
        snapshot.watch_session = (
          await fastify.prisma.watchSession.findMany({ where: { userId, date: { gte: since } } })
        ).map(toApiWatchSession)
        break
      case 'dream':
        snapshot.dream = (await fastify.prisma.dream.findMany({ where: { userId } })).map(
          (dream) => ({
            id: dream.id,
            userId,
            title: dream.title,
            narrative: dream.narrative,
            emotions: dream.emotions,
            symbols: dream.symbols,
            clarityRating: dream.clarityRating,
            createdAt: dream.createdAt.toISOString(),
            updatedAt: dream.updatedAt.toISOString(),
          }),
        )
        break
    }
  }
  return snapshot
}
