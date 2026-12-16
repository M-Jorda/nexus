import type { ComponentType } from 'react';
import { TodayRecallLine } from '../components/examen/TodayRecallLine';
import { TodaySessionLine, TodayVideoLines } from '../components/sport/TodaySport';
import { TodayMealsLine } from '../components/nutrition/TodayMealsLine';
import { WeightTodayLine } from '../components/health/WeightTodayLine';
import { TodayTasksLine } from '../components/memoire/TodayTasksLine';
import { TodayPlanLine } from '../components/memoire/TodayPlanLine';
import { isOn, type FeatureId } from './index';

// Mel, 2026-11-04 — the Aujourd'hui card gathers a line from each feature
// that is on, in this order. A feature that is off brings nothing and reads
// nothing (its line, and the line's queries, are never mounted).
const TODAY_LINES: ReadonlyArray<{ feature: FeatureId; Line: ComponentType }> = [
  { feature: 'memoire', Line: TodayPlanLine },
  { feature: 'cap', Line: TodayRecallLine },
  { feature: 'sport', Line: TodaySessionLine },
  { feature: 'repas', Line: TodayMealsLine },
  { feature: 'poids', Line: WeightTodayLine },
  { feature: 'memoire', Line: TodayTasksLine },
  { feature: 'sport', Line: TodayVideoLines },
];

export function todayLines(): ComponentType[] {
  return TODAY_LINES.filter((entry) => isOn(entry.feature)).map((entry) => entry.Line);
}
