import { Q } from '@nozbe/watermelondb';
import { stepsAdjustmentOf } from '@nexus/types';
import { database } from '../offline/database';
import type { DailyActivityModel } from '../offline/models/DailyActivityModel';
import type { CoachWeek, CoachWeekPart } from '../features/coach-week';

// The coach's week: the steps of each day, and the step goal's proposed
// change (Mel, 2026-10-12, as the PC's review).
export async function energyCoachWeek(week: CoachWeek): Promise<CoachWeekPart> {
  const activity = await database
    .get<DailyActivityModel>('daily_activities')
    .query(Q.where('deleted', Q.notEq(true)), Q.where('date', Q.oneOf(week.days)))
    .fetch();
  const steps = activity
    .filter((row) => row.steps)
    .map((row) => `${row.date} ${row.steps} pas`)
    .sort();
  const adjust = stepsAdjustmentOf(
    activity.map((row) => row.steps),
    week.profile?.personalInfo?.stepsGoal ?? 10_000,
  );
  return {
    lines: [
      `Pas par jour : ${steps.join(' ; ') || 'aucune donnée de la montre'}.`,
      ...(adjust
        ? [
            `Réglage proposé (objectifs du jour) : objectif de pas ${adjust.stepsGoal.from} → ${adjust.stepsGoal.to} (moyenne de la semaine ${adjust.stepsGoal.average}). Mentionne-le dans tip.`,
          ]
        : []),
    ],
    adjust,
  };
}
