import { Q } from '@nozbe/watermelondb';
import { database } from '../offline/database';
import type { WeightLogModel } from '../offline/models/WeightLogModel';
import { addDaysKey } from '../lib/week';
import type { CoachWeek, CoachWeekPart } from '../features/coach-week';

// The coach's week: the weigh-ins of the last eight weeks.
export async function weightCoachWeek(week: CoachWeek): Promise<CoachWeekPart> {
  const weights = await database
    .get<WeightLogModel>('weight_logs')
    .query(
      Q.where('deleted', Q.notEq(true)),
      Q.where('date', Q.gte(addDaysKey(week.start, -49))),
      Q.sortBy('date', Q.asc),
    )
    .fetch();
  return {
    lines: [`Pesées (8 semaines) : ${weights.map((w) => `${w.logDate} ${w.weightKg} kg`).join(' ; ') || 'aucune'}.`],
  };
}
