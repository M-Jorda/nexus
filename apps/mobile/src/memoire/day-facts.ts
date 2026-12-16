import type { Task } from '@nexus/types';
import { listTasks } from '../offline/memoire-repo';
import { localDayKey } from '../lib/void-day';

// Mel, 2026-11-04 — Mémoire's facts of the day, for the evening's examen.
// For the AI: in French.
export async function tasksDayFacts(today: string): Promise<string[]> {
  const done = await listTasks('done').catch(() => [] as Task[]);
  const doneToday = done.filter((task) => task.doneAt && localDayKey(new Date(task.doneAt)) === today);
  return doneToday.length > 0 ? [`Tâches faites : ${doneToday.map((task) => task.title).join(', ')}`] : [];
}
