import { Q } from '@nozbe/watermelondb';
import { database } from '../offline/database';
import type { TaskModel } from '../offline/models/TaskModel';
import type { CoachWeek, CoachWeekPart } from '../features/coach-week';

// The coach's week: the tasks done.
export async function tasksCoachWeek(week: CoachWeek): Promise<CoachWeekPart> {
  const done = await database
    .get<TaskModel>('tasks')
    .query(Q.where('deleted', Q.notEq(true)), Q.where('done_at', Q.gte(week.since)))
    .fetchCount();
  return { lines: [`Tâches faites : ${done}.`] };
}
