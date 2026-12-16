import type { WeightGoal, WeightLog } from '@nexus/types';
import { formatKg } from './format';
import { addDaysKey, mondayOfKey } from './week';
import { isMajor } from './weight-goals';
import { dailyWeighIns, weeklyAverages } from './weight-weeks';
import { L } from '../i18n';
import { formatWeight } from './units';

// Mel, 2026-10-10 — « lorsqu'une étape mineure est atteinte (poids moyen de
// la semaine) une félicitation sur l'accueil du coach, si l'étape est
// toujours bonne la semaine suivante, pareil, ou au contraire un message de
// faire attention, et lorsqu'une étape majeure est atteinte, le coach
// félicite et propose de se faire plaisir… un petit cadeau ». Read from the
// finished weeks' mean weights alone: nothing stored, the phone and the PC
// can't disagree.

export type MilestoneNewsKind = 'reached' | 'held' | 'slipped';

export interface MilestoneNews {
  kind: MilestoneNewsKind;
  major: boolean;
  goalKg: number;
  // The last finished week's mean.
  averageKg: number;
  reward: string | null;
  title: string;
  body: string;
}

const crossed = (losing: boolean, averageKg: number, goalKg: number) =>
  losing ? averageKg <= goalKg : averageKg >= goalKg;

// `logs` date-ascending (as the API sends them); `today` the phone's day.
export function milestoneNews(goals: WeightGoal[], logs: WeightLog[], today: string): MilestoneNews[] {
  const daily = dailyWeighIns(logs);
  const startKg = daily[0]?.weightKg;
  if (startKg === undefined || goals.length === 0) return [];
  const lastWeek = addDaysKey(mondayOfKey(today), -7);
  const weeks = weeklyAverages(daily).filter((week) => week.monday <= lastWeek);
  const meanOf = (monday: string) => weeks.find((week) => week.monday === monday)?.weightKg ?? null;
  const last = meanOf(lastWeek);
  const before = addDaysKey(lastWeek, -7);

  const news: MilestoneNews[] = [];
  goals.forEach((goal, index) => {
    const losing = goal.weightKg < startKg;
    const first = weeks.find((week) => crossed(losing, week.weightKg, goal.weightKg))?.monday ?? null;
    const major = isMajor(goals, index);
    const reward = goal.reward?.trim() || null;
    const kg = formatWeight(goal.weightKg);
    if (first === lastWeek && last !== null) {
      news.push({
        kind: 'reached',
        major,
        goalKg: goal.weightKg,
        averageKg: last,
        reward,
        title: L().cap.milestone.reached(major, kg),
        body: major
          ? `${L().cap.milestone.average(formatKg(last))} ${reward ? L().cap.milestone.rewardPlanned(reward) : L().cap.milestone.rewardNone}`
          : `${L().cap.milestone.average(formatKg(last))} ${L().cap.milestone.keepGoing}`,
      });
    } else if (first === before && last !== null) {
      const held = crossed(losing, last, goal.weightKg);
      news.push({
        kind: held ? 'held' : 'slipped',
        major,
        goalKg: goal.weightKg,
        averageKg: last,
        reward,
        title: held ? L().cap.milestone.held(kg) : L().cap.milestone.slipped(kg),
        body: held
          ? L().cap.milestone.heldBody(losing, kg, formatKg(last))
          : L().cap.milestone.slippedBody(losing, kg, formatKg(last)),
      });
    }
  });
  // Several crossed in one week: one says it all — the furthest major one
  // (its reward), else the furthest.
  const reached = news.filter((item) => item.kind === 'reached');
  const majors = reached.filter((item) => item.major);
  const lead = majors[majors.length - 1] ?? reached[reached.length - 1];
  const kept = lead ? [lead] : [];
  return [...kept, ...news.filter((item) => item.kind !== 'reached')];
}
