import type { UserProfile, WeeklyReview } from '@nexus/types';
import { isOn, type FeatureId } from './index';
import { sportCoachWeek } from '../training/coach-week';
import { mealsCoachWeek } from '../nutrition/coach-week';
import { notesCoachWeek } from '../notes/coach-week';
import { tasksCoachWeek } from '../memoire/coach-week';
import { capCoachWeek } from '../voies/coach-week';
import { energyCoachWeek } from '../energie/coach-week';
import { weightCoachWeek } from '../health/coach-week';

// Mel, 2026-11-04 — the coach's week (src/ai/coach-here.ts) gathers what
// each feature that is on brings: its lines of numbers for the prompt, and
// maybe a goal to adjust. A feature that is off reads nothing.

export interface CoachWeek {
  // Monday, and the week's seven day keys.
  start: string;
  days: string[];
  // Monday 00:00, local time, in ms.
  since: number;
  profile: UserProfile | null;
  firstName: string | null;
}

export interface CoachWeekPart {
  lines: string[];
  adjust?: WeeklyReview['adjust'];
}

const COACH_WEEK: ReadonlyArray<{ feature: FeatureId; part: (week: CoachWeek) => Promise<CoachWeekPart> }> = [
  { feature: 'sport', part: sportCoachWeek },
  { feature: 'repas', part: mealsCoachWeek },
  { feature: 'notes', part: notesCoachWeek },
  { feature: 'memoire', part: tasksCoachWeek },
  { feature: 'cap', part: capCoachWeek },
  { feature: 'energie', part: energyCoachWeek },
  { feature: 'poids', part: weightCoachWeek },
];

export async function coachWeekParts(week: CoachWeek): Promise<CoachWeekPart[]> {
  return Promise.all(COACH_WEEK.filter((entry) => isOn(entry.feature)).map((entry) => entry.part(week)));
}
