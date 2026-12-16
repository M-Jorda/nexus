import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { PrismaClient, StoredFile } from '@prisma/client'
import { z } from 'zod'
import { generateJsonWithImage } from './ai/llm-chat-service.js'
import { tagNote } from './ai/tagger-service.js'
import { FILES_DIR, storedPath } from '../lib/stored-files.js'
import { NexusError } from '../lib/nexus-error.js'
import {
  AI_RETRY_JOB_OPTIONS,
  RETRY_JOB_OPTIONS,
  embeddingQueue,
  graphQueue,
  maintenanceQueue,
  sortQueue,
} from '../workers/queue-registry.js'

// Mel, 2026-10-12 — « tous les fichiers passés seront lus et alimenteront
// l'app, mais je veux garder une copie sur le PC, toujours »: a file from
// the phone or the web page is written under files/ first, then read by
// the AI (Claude, Gemini standing in) unless the phone read it already;
// what it says becomes a note « Pour NEXUS », which the sort files like any
// other (the trip's event, a deadline's task). Never deleted from here.

export const MAX_FILE_BYTES = 25 * 1024 * 1024
// What the AI reads directly; any other file is kept, not read.
const READABLE = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
const TEXT = /^text\//

export interface StoredFileView {
  id: string
  name: string
  mimeType: string
  size: number
  source: string
  noteId: string | null
  readAt: string | null
  createdAt: string
}

export function toView(file: StoredFile): StoredFileView {
  return {
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    size: file.size,
    source: file.source,
    noteId: file.noteId,
    readAt: file.readAt?.toISOString() ?? null,
    createdAt: file.createdAt.toISOString(),
  }
}

export async function saveFile(
  prisma: PrismaClient,
  input: {
    userId: string
    id?: string
    name: string
    mimeType: string
    bytes: Buffer
    source: 'phone' | 'web'
    // Read on the phone already: its note, nothing to read again.
    noteId?: string | null
  },
): Promise<StoredFileView> {
  if (input.bytes.length > MAX_FILE_BYTES) throw new NexusError('FILE_TOO_LARGE', 413, 'File over 25 MB')
  const name = input.name.trim().slice(0, 200) || 'fichier'
  if (input.id) {
    const existing = await prisma.storedFile.findUnique({ where: { id: input.id } })
    // A retry of the same upload: already kept.
    if (existing) {
      if (existing.userId !== input.userId) throw new NexusError('FILE_ID_CONFLICT', 409, 'This file id is in use')
      return toView(existing)
    }
  }
  const note = input.noteId
    ? await prisma.note.findFirst({ where: { id: input.noteId, userId: input.userId }, select: { id: true } })
    : null
  // Read on the phone, its note not here yet: sent again after the sync
  // (else it would be read twice, two notes).
  if (input.noteId && !note) throw new NexusError('NOTE_NOT_YET', 409, 'The note of this file has not arrived yet')
  const file = await prisma.storedFile.create({
    data: {
      ...(input.id && { id: input.id }),
      userId: input.userId,
      name,
      mimeType: input.mimeType,
      size: input.bytes.length,
      source: input.source,
      noteId: note?.id ?? null,
      readAt: note ? new Date() : null,
    },
  })
  try {
    await mkdir(FILES_DIR, { recursive: true })
    await writeFile(storedPath(file.id, name), input.bytes)
  } catch (err) {
    await prisma.storedFile.delete({ where: { id: file.id } }).catch(() => undefined)
    throw err
  }
  if (!note) {
    await maintenanceQueue.add('read-file', { fileId: file.id }, { ...AI_RETRY_JOB_OPTIONS, removeOnComplete: true })
  }
  return toView(file)
}

export async function listFiles(prisma: PrismaClient, userId: string): Promise<StoredFileView[]> {
  const files = await prisma.storedFile.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 500 })
  return files.map(toView)
}

export async function fileBytes(
  prisma: PrismaClient,
  userId: string,
  id: string,
): Promise<{ file: StoredFile; bytes: Buffer }> {
  const file = await prisma.storedFile.findFirst({ where: { id, userId } })
  if (!file) throw new NexusError('FILE_NOT_FOUND', 404, 'File not found')
  return { file, bytes: await readFile(storedPath(file.id, file.name)) }
}

const readSchema = z.object({ summary: z.string() })
const READ_SCHEMA = { type: 'OBJECT', properties: { summary: { type: 'STRING' } }, required: ['summary'] }
const READ_SYSTEM = `Tu lis un fichier que Mel a confié à son application NEXUS (un billet, un contrat, une facture, une ordonnance, une photo…). Tu le résumes pour que l'app s'en serve, en français, sans rien inventer.`
const readPrompt = (name: string) =>
  `Fichier : « ${name} ». Écris summary : ce qu'il faut en retenir, en 2 à 8 lignes — le type de document, puis les dates (AAAA-MM-JJ quand elles sont écrites, avec le jour), heures, lieux, montants, références, noms, échéances. Écris comme une note de Mel (« Billet de train Paris → Madrid le jeudi 12 novembre, départ 8 h 15… »), pour que les dates et les rendez-vous deviennent ensuite des événements ou des tâches.`

// The job (maintenance-worker.ts): read once, then the note it gives is
// filed like any other.
export async function readStoredFile(prisma: PrismaClient, fileId: string): Promise<'read' | 'already' | 'missing'> {
  const file = await prisma.storedFile.findUnique({ where: { id: fileId } })
  if (!file) return 'missing'
  if (file.readAt) return 'already'
  const bytes = await readFile(storedPath(file.id, file.name))
  let summary: string
  if (READABLE.has(file.mimeType)) {
    const { value } = await generateJsonWithImage(
      readPrompt(file.name),
      READ_SYSTEM,
      READ_SCHEMA,
      { base64: bytes.toString('base64'), mimeType: file.mimeType },
      { claude: 'sonnet', claudeTimeoutMs: 240_000, timeoutMs: 90_000 },
    )
    summary = readSchema.parse(value).summary.trim()
  } else if (TEXT.test(file.mimeType)) {
    summary = bytes.toString('utf-8').trim().slice(0, 8_000)
  } else {
    summary = `Gardé sur le PC (format ${file.mimeType} : pas lu par l'IA).`
  }
  const content = `📎 ${file.name}\n${summary || 'Rien de lisible.'}`.slice(0, 10_000)
  const { language, tags } = tagNote(content)
  const note = await prisma.$transaction(async (tx) => {
    // Mel, 2026-10-21: no longer « Pour NEXUS » by Mel's hand — the AI
    // files it like any note, so a paper goes into « Mes papiers » and a
    // ticket's event shows while it is ahead.
    const created = await tx.note.create({ data: { userId: file.userId, content, language, tags } })
    await tx.storedFile.update({ where: { id: file.id }, data: { noteId: created.id, readAt: new Date() } })
    return created
  })
  await embeddingQueue.add('generate-embeddings', { entityType: 'note', entityId: note.id }, RETRY_JOB_OPTIONS)
  await graphQueue.add('sync-graph-node', { entityType: 'note', entityId: note.id, operation: 'upsert' }, RETRY_JOB_OPTIONS)
  // The sort turns what it says into events and tasks.
  await sortQueue.add('sort-note', { noteId: note.id }, AI_RETRY_JOB_OPTIONS)
  return 'read'
}
