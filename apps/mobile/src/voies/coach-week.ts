import { Q } from '@nozbe/watermelondb';
import { battleLineOf, prioritiesLineOf, prioritiesOfWeek, promptName, ventLineOf } from '@nexus/types';
import { database } from '../offline/database';
import type { ExamenLogModel } from '../offline/models/ExamenLogModel';
import type { CardModel } from '../offline/models/CardModel';
import type { TaskModel } from '../offline/models/TaskModel';
import { listActiveBattles } from '../offline/voies-repo';
import { addDaysKey } from '../lib/week';
import type { CoachWeek, CoachWeekPart } from '../features/coach-week';

const alive = Q.where('deleted', Q.notEq(true));

// The coach's week, as the PC's review: the evening examens, the week's
// priorities (Mel, 2026-10-17), the Feu's projects and what the Vent brought
// in (cards with their source, 2026-10-12).
export async function capCoachWeek(week: CoachWeek): Promise<CoachWeekPart> {
  const [examens, battles, learnt, tasksDone] = await Promise.all([
    database
      .get<ExamenLogModel>('examen_logs')
      .query(alive, Q.where('date', Q.oneOf(week.days)))
      .fetchCount(),
    listActiveBattles().catch(() => []),
    database
      .get<CardModel>('cards')
      .query(alive, Q.where('source', Q.notEq(null)), Q.where('created_at', Q.gte(week.since)))
      .fetch(),
    // The priorities done are told from the tasks done (the tables are shared,
    // whether Mémoire is on or not).
    database
      .get<TaskModel>('tasks')
      .query(alive, Q.where('done_at', Q.gte(week.since)), Q.sortBy('done_at', Q.asc))
      .fetch(),
  ]);
  const info = week.profile?.personalInfo;
  const priorities = prioritiesLineOf(
    promptName(week.firstName),
    prioritiesOfWeek(info, week.start),
    tasksDone.map((task) => task.title),
    prioritiesOfWeek(info, addDaysKey(week.start, 7)),
  );
  const battle = battleLineOf(battles);
  const vent = ventLineOf(learnt.map((card) => card.source ?? '').filter(Boolean));
  return {
    lines: [
      `Examens du soir : ${examens}.`,
      ...(priorities ? [priorities] : []),
      ...(battle ? [`${battle} Parle-en dans improve ou tip.`] : []),
      ...(vent ? [vent] : []),
    ],
  };
}
