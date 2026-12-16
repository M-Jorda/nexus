import neo4j from 'neo4j-driver'
import { Worker, type Job } from 'bullmq'
import type { ComputeGraphEdgesJob, SyncGraphNodeJob } from '@nexus/types'
import { PrismaClient } from '../lib/prisma-client.js'
import { parseEnv } from '../config/env.js'
import * as graphService from '../services/graph-service.js'
import { computeGraphEdgesJobSchema, syncGraphNodeJobSchema } from '../schemas/graph-schema.js'
import { connection, graphQueue } from './queue-registry.js'

// Standalone client/driver — this worker runs outside any Fastify request's
// lifecycle, so there's no `fastify.prisma`/`fastify.neo4j` decoration to
// reuse (same reasoning as transcription-worker.ts).
const prisma = new PrismaClient()
const env = parseEnv()
const driver = neo4j.driver(env.NEXUS_NEO4J_URI, neo4j.auth.basic(env.NEXUS_NEO4J_USER, env.NEXUS_NEO4J_PASSWORD))

async function enqueueOrLog(job: Job, jobName: string, enqueue: () => Promise<unknown>): Promise<void> {
  try {
    await enqueue()
  } catch (err) {
    job.log(`Failed to enqueue ${jobName}: ${String(err)}`)
  }
}

async function labelFor(entityType: 'note' | 'dream', entityId: string): Promise<string | null> {
  if (entityType === 'note') {
    const note = await prisma.note.findUnique({ where: { id: entityId }, select: { content: true } })
    return note ? note.content.slice(0, 80) : null
  }
  const dream = await prisma.dream.findUnique({
    where: { id: entityId },
    select: { title: true, narrative: true },
  })
  if (!dream) {
    return null
  }
  return (dream.title ?? dream.narrative).slice(0, 80)
}

async function processSyncGraphNodeJob(job: Job<SyncGraphNodeJob>): Promise<void> {
  const { entityType, entityId, operation } = syncGraphNodeJobSchema.parse(job.data)

  if (operation === 'delete') {
    await graphService.deleteNode(driver, entityId)
    return
  }

  const [entity, label] = await Promise.all([
    entityType === 'note'
      ? prisma.note.findUnique({ where: { id: entityId }, select: { userId: true, createdAt: true } })
      : prisma.dream.findUnique({ where: { id: entityId }, select: { userId: true, createdAt: true } }),
    labelFor(entityType, entityId),
  ])

  if (!entity || label === null) {
    // Entity was deleted while this job was queued/retrying — nothing left
    // to sync. Not transient, so don't let BullMQ retry it.
    job.log(`${entityType} ${entityId} no longer exists — skipping graph sync`)
    return
  }

  await graphService.upsertNode(driver, {
    id: entityId,
    type: entityType,
    userId: entity.userId,
    label,
    createdAt: entity.createdAt.toISOString(),
  })

  await enqueueOrLog(job, 'compute-graph-edges', () => graphQueue.add('compute-graph-edges', { entityType, entityId }))
}

async function processComputeGraphEdgesJob(job: Job<ComputeGraphEdgesJob>): Promise<void> {
  const { entityType, entityId } = computeGraphEdgesJobSchema.parse(job.data)

  const entity =
    entityType === 'note'
      ? await prisma.note.findUnique({ where: { id: entityId }, select: { userId: true } })
      : await prisma.dream.findUnique({ where: { id: entityId }, select: { userId: true } })

  if (!entity) {
    job.log(`${entityType} ${entityId} no longer exists — skipping edge computation`)
    return
  }

  await graphService.computeEdges(driver, prisma, entity.userId, entityType, entityId)
}

type GraphJob = SyncGraphNodeJob | ComputeGraphEdgesJob

async function processGraphJob(job: Job<GraphJob>): Promise<void> {
  switch (job.name) {
    case 'sync-graph-node':
    case 'delete-graph-node':
      await processSyncGraphNodeJob(job as Job<SyncGraphNodeJob>)
      return
    case 'compute-graph-edges':
      await processComputeGraphEdgesJob(job as Job<ComputeGraphEdgesJob>)
      return
    default:
      job.log(`Unknown graph job name: ${job.name}`)
  }
}

let worker: Worker<GraphJob> | null = null

export function startGraphWorker(): Worker<GraphJob> {
  if (worker) {
    return worker
  }
  worker = new Worker<GraphJob>('graph-queue', processGraphJob, { connection })
  worker.on('failed', (job, err) => {
    console.error(`${job?.name ?? 'graph'} job ${job?.id} failed after ${job?.attemptsMade ?? '?'} attempt(s):`, err)
  })
  return worker
}

export async function closeGraphWorker(): Promise<void> {
  await worker?.close()
  worker = null
  await Promise.all([prisma.$disconnect(), driver.close()])
}
