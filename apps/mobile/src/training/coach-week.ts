import { Q } from '@nozbe/watermelondb';
import { database } from '../offline/database';
import type { WorkoutLogModel } from '../offline/models/WorkoutLogModel';
import type { CoachWeek, CoachWeekPart } from '../features/coach-week';

// The coach's week: the sessions done.
export async function sportCoachWeek(week: CoachWeek): Promise<CoachWeekPart> {
  const workouts = await database
    .get<WorkoutLogModel>('workout_logs')
    .query(Q.where('deleted', Q.notEq(true)), Q.where('date', Q.oneOf(week.days)), Q.where('ended_at', Q.notEq(null)))
    .fetch();
  return {
    lines: [
      `Séances faites : ${workouts.length}${workouts.length ? ` (${workouts.map((w) => `${w.date} ${w.name}`).join(' ; ')})` : ''}.`,
    ],
  };
}
