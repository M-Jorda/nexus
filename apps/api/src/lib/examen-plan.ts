import type { Prisma, PrismaClient } from '@prisma/client'
import { addDays, dayDate, dayKey } from './day-keys.js'

// Mel, 2026-10-10 — « que l'IA crée une journée temporaire, et le soir me
// redemande ce que j'ai fait »: the tasks the evening examen's note gives for
// the next day are its plan ('plan'), kept out of the calendar, the lists and
// the reminders; the next examen asks what was done. Run when the note is
// sorted and when the examen arrives — whichever comes last finds the other.
// Only the next day's tasks; any other date is a real commitment.
export async function planFromExamen(
  db: Prisma.TransactionClient | PrismaClient,
  userId: string,
  noteId: string,
): Promise<number> {
  const log = await db.examenLog.findFirst({ where: { userId, noteId }, select: { date: true } })
  if (!log) return 0
  const { count } = await db.task.updateMany({
    where: {
      userId,
      sourceNoteId: noteId,
      origin: 'ai',
      // A battle's step stays a real task (the Feu follows it).
      battleId: null,
      dueDate: dayDate(addDays(dayKey(log.date), 1)),
    },
    data: { origin: 'plan' },
  })
  return count
}
