import { isOn, type FeatureId } from './index';
import { sessionDays, sportDayFacts } from '../training/day-facts';
import { energyDayFacts, energyLinks } from '../energie/day-facts';
import { mealsDayFacts } from '../nutrition/day-facts';
import { tasksDayFacts } from '../memoire/day-facts';
import { eventsDayFacts } from '../calendrier/day-facts';

// Mel, 2026-11-04 — the evening's examen (Cap, src/voies/examen-day.ts)
// gathers what each feature that is on brings: the day's facts (for its
// questions and the coach's follow-up), and what the evenings show.

const DAY_FACTS: ReadonlyArray<{ feature: FeatureId; facts: (today: string) => Promise<string[]> }> = [
  { feature: 'sport', facts: sportDayFacts },
  { feature: 'energie', facts: energyDayFacts },
  { feature: 'repas', facts: mealsDayFacts },
  { feature: 'memoire', facts: tasksDayFacts },
  { feature: 'calendrier', facts: eventsDayFacts },
];

export async function dayFacts(today: string): Promise<string[]> {
  const parts = await Promise.all(
    DAY_FACTS.filter((entry) => isOn(entry.feature)).map((entry) => entry.facts(today).catch(() => [])),
  );
  return parts.flat();
}

// What the evenings show: energy's links (with the sessions when Sport is on).
export async function eveningLinks(today: string): Promise<string[]> {
  if (!isOn('energie')) return [];
  const sessions = isOn('sport') ? await sessionDays() : null;
  return energyLinks(today, sessions).catch(() => []);
}
