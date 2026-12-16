import type { Prisma, PrismaClient } from '@prisma/client'

type Db = PrismaClient | Prisma.TransactionClient

// Epic 22 (Eau): a learning dictated from a socle. The notions the AI sort
// drew from the note are filed under the socle; if it drew none, the note
// itself becomes one (a learning is never lost). Returns the socle's
// notions from this note.
export async function linkLearning(
  db: Db,
  userId: string,
  noteId: string,
  habitId: string,
): Promise<number> {
  await db.card.updateMany({
    where: { userId, sourceNoteId: noteId, habitId: null },
    data: { habitId },
  })
  const linked = await db.card.count({ where: { userId, sourceNoteId: noteId, habitId } })
  if (linked > 0) return linked
  const note = await db.note.findFirst({ where: { id: noteId, userId }, select: { content: true } })
  const content = note?.content.trim() ?? ''
  if (!content) return 0
  const firstLine = content.split(/(?<=[.!?])\s|\n/)[0] ?? content
  const title =
    firstLine.length > 80 ? `${firstLine.slice(0, 80).replace(/\s+\S*$/, '')}…` : firstLine
  await db.card.create({
    data: {
      userId,
      kind: 'notion',
      title,
      body: content.slice(0, 5000),
      origin: 'ai',
      sourceNoteId: noteId,
      habitId,
    },
  })
  return 1
}
