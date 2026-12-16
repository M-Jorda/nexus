import type { Prisma, PrismaClient } from '@prisma/client'

// Mel, 2026-10-10 — the voice answers to the app's own questions (the
// evening examen, « qu'as-tu appris ») are not notes Mel wrote: importance
// 'app' (out of the list, under « Pour NEXUS », still searchable), set as a
// choice so the classifier never judges them again. A note Mel already
// marked keeps that choice.
export async function markAppAnswer(
  db: Prisma.TransactionClient | PrismaClient,
  userId: string,
  noteId: string,
): Promise<void> {
  await db.note.updateMany({
    where: { id: noteId, userId, OR: [{ importanceBy: null }, { importanceBy: 'ai' }] },
    data: { importance: 'app', importanceBy: 'mel' },
  })
}
