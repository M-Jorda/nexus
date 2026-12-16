import type { Card, PruneItem, Vent, VentSchool } from './entities'
import { addDays } from './calendar'

// Story 27.3 — La Voie's Vent and the Vide's let-go list, computed from
// already-loaded rows, shared by the API (vent-service.ts, void-service.ts)
// and the phone.

const RECENT_NOTIONS = 20

// The notions with a school (source), newest first, gathered by school.
export function buildVent(cards: readonly Card[], weekStart: string): Vent {
  const withSource = cards.filter((card) => card.source)
  const schools = new Map<string, VentSchool>()
  for (const card of withSource) {
    const key = card.source!.trim().toLowerCase()
    const school = schools.get(key)
    if (school) {
      school.count += 1
      school.personId ??= card.personId
    } else {
      schools.set(key, { name: card.source!.trim(), personId: card.personId, count: 1, lastAt: card.createdAt })
    }
  }
  const since = `${weekStart}T00:00:00.000Z`
  return {
    weekCount: withSource.filter((card) => card.createdAt >= since).length,
    schools: [...schools.values()].sort((a, b) => b.count - a.count || b.lastAt.localeCompare(a.lastAt)),
    recent: withSource.slice(0, RECENT_NOTIONS),
  }
}

export const PRUNE_KEEP_DAYS = 60
export const STALE_TASK_DAYS = 30
export const OVERDUE_TASK_DAYS = 14
export const SOCLE_WINDOW_DAYS = 30
export const SOCLE_MIN_DONE = 6
const DAY_MS = 86_400_000

export interface PruneData {
  today: string
  now: number
  // Kept for a while ("type:id").
  kept: ReadonlySet<string>
  // Socles older than the window, not archived; done days in the window.
  socles: ReadonlyArray<{ id: string; name: string; minimal: string | null; createdDay: string; doneDays: number }>
  // Open tasks, oldest first; whether they are a step of the battle under way.
  tasks: ReadonlyArray<{ id: string; title: string; createdAt: number; dueDate: string | null; activeBattleStep: boolean }>
}

export function buildPruneItems(data: PruneData): PruneItem[] {
  const items: PruneItem[] = []
  for (const socle of data.socles) {
    if (socle.createdDay > addDays(data.today, -SOCLE_WINDOW_DAYS)) continue
    if (socle.doneDays >= SOCLE_MIN_DONE || data.kept.has(`socle:${socle.id}`)) continue
    items.push({
      type: 'socle',
      id: socle.id,
      title: socle.name,
      reason: `Fait ${socle.doneDays} jour${socle.doneDays > 1 ? 's' : ''} sur ${SOCLE_WINDOW_DAYS}${socle.minimal ? ` — ou garde « ${socle.minimal} »` : ''}`,
    })
  }
  const overdueBefore = addDays(data.today, -OVERDUE_TASK_DAYS)
  for (const task of data.tasks) {
    if (task.activeBattleStep || data.kept.has(`task:${task.id}`)) continue
    const stale = task.dueDate === null && task.createdAt < data.now - STALE_TASK_DAYS * DAY_MS
    const overdue = task.dueDate !== null && task.dueDate < overdueBefore
    if (!stale && !overdue) continue
    const reason = task.dueDate
      ? `En retard de ${Math.round((Date.parse(`${data.today}T00:00:00Z`) - Date.parse(`${task.dueDate}T00:00:00Z`)) / DAY_MS)} jours`
      : `Ouverte depuis ${Math.round((data.now - task.createdAt) / DAY_MS)} jours, sans date`
    items.push({ type: 'task', id: task.id, title: task.title, reason })
  }
  return items
}
