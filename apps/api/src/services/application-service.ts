import type { FastifyInstance } from 'fastify'
import type {
  Card as PrismaCard,
  JobApplication as PrismaApplication,
  JobInterview as PrismaInterview,
} from '@prisma/client'
import type { ApplicationStatus, ItemOrigin, JobApplication, JobInterview } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import type { AddInterviewInput, SaveApplicationInput } from '../schemas/memoire-schema.js'
import { toApiCard } from './card-service.js'
import { dateOrNull } from './task-service.js'

// Epic 18 (FR-37) — job applications, their interviews and the notions
// stumbled on during them (Cards with applicationId).

const notFound = () => new NexusError('APPLICATION_NOT_FOUND', 404, 'Application not found')
const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null)

function toApiInterview(interview: PrismaInterview): JobInterview {
  return {
    id: interview.id,
    date: day(interview.date),
    notes: interview.notes,
    sourceNoteId: interview.sourceNoteId,
    createdAt: interview.createdAt.toISOString(),
  }
}

function toApiApplication(
  application: PrismaApplication & { interviews: PrismaInterview[]; cards: PrismaCard[] },
): JobApplication {
  return {
    id: application.id,
    company: application.company,
    role: application.role,
    status: application.status as ApplicationStatus,
    appliedAt: day(application.appliedAt),
    notes: application.notes,
    origin: application.origin as ItemOrigin,
    sourceNoteId: application.sourceNoteId,
    interviews: [...application.interviews]
      .sort((a, b) => (day(a.date) ?? '').localeCompare(day(b.date) ?? ''))
      .map(toApiInterview),
    cards: [...application.cards]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map(toApiCard),
    createdAt: application.createdAt.toISOString(),
    updatedAt: application.updatedAt.toISOString(),
  }
}

const include = { interviews: true, cards: true } as const

export async function list(fastify: FastifyInstance, userId: string): Promise<JobApplication[]> {
  const rows = await fastify.prisma.jobApplication.findMany({
    where: { userId },
    orderBy: { updatedAt: 'desc' },
    include,
  })
  return rows.map(toApiApplication)
}

export async function get(
  fastify: FastifyInstance,
  userId: string,
  id: string,
): Promise<JobApplication> {
  const row = await fastify.prisma.jobApplication.findFirst({ where: { id, userId }, include })
  if (!row) {
    throw notFound()
  }
  return toApiApplication(row)
}

function fields(body: SaveApplicationInput) {
  return {
    company: body.company,
    role: body.role,
    status: body.status,
    appliedAt: dateOrNull(body.appliedAt),
    notes: body.notes,
  }
}

export async function create(
  fastify: FastifyInstance,
  userId: string,
  body: SaveApplicationInput,
): Promise<JobApplication> {
  const row = await fastify.prisma.jobApplication.create({
    data: { userId, ...fields(body) },
    include,
  })
  return toApiApplication(row)
}

export async function update(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  body: SaveApplicationInput,
): Promise<JobApplication> {
  const result = await fastify.prisma.jobApplication.updateMany({
    where: { id, userId },
    data: fields(body),
  })
  if (result.count === 0) {
    throw notFound()
  }
  return get(fastify, userId, id)
}

// Its interviews go with it; its notion cards stay (applicationId → null).
export async function remove(fastify: FastifyInstance, userId: string, id: string): Promise<void> {
  const result = await fastify.prisma.jobApplication.deleteMany({ where: { id, userId } })
  if (result.count === 0) {
    throw notFound()
  }
}

export async function addInterview(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  body: AddInterviewInput,
): Promise<JobApplication> {
  const owned = await fastify.prisma.jobApplication.findFirst({
    where: { id, userId },
    select: { id: true },
  })
  if (!owned) {
    throw notFound()
  }
  await fastify.prisma.jobInterview.create({
    data: { applicationId: id, date: dateOrNull(body.date), notes: body.notes },
  })
  // Having an interview moves an "applied" application forward.
  await fastify.prisma.jobApplication.updateMany({
    where: { id, userId, status: 'applied' },
    data: { status: 'interview' },
  })
  return get(fastify, userId, id)
}

export async function removeInterview(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  interviewId: string,
): Promise<JobApplication> {
  const result = await fastify.prisma.jobInterview.deleteMany({
    where: { id: interviewId, applicationId: id, application: { userId } },
  })
  if (result.count === 0) {
    throw new NexusError('INTERVIEW_NOT_FOUND', 404, 'Interview not found')
  }
  return get(fastify, userId, id)
}
