import { activityBetween } from '../offline/energy-repo';
import { listEnergyRatings } from '../offline/energy-rating-repo';
import { addDaysKey } from '../lib/week';
import { formatNumber } from '../i18n/format';
import { L } from '../i18n';

// Mel, 2026-11-04 — Énergie's facts of the day, for the evening's examen.
// For the AI: in French.
export async function energyDayFacts(today: string): Promise<string[]> {
  const day = (await activityBetween(today, today).catch(() => []))[0];
  const facts: string[] = [];
  if (day?.steps) facts.push(`${day.steps} pas`);
  if (day?.sleepMinutes) facts.push(`Nuit de ${Math.floor(day.sleepMinutes / 60)} h ${day.sleepMinutes % 60}`);
  return facts;
}

const tenth = (value: number) => {
  const rounded = Math.round(value * 10) / 10;
  return formatNumber(rounded, Number.isInteger(rounded) ? 0 : 1);
};

// Energy's links, shown after the examen: the felt energy (1–5) on days with
// a session (when Sport is on: `sessions`) or a good night, against the
// others — over six weeks, only with enough days each side.
export async function energyLinks(today: string, sessions: Set<string> | null): Promise<string[]> {
  const from = addDaysKey(today, -42);
  const [ratings, activity] = await Promise.all([
    listEnergyRatings().catch(() => []),
    activityBetween(from, today).catch(() => []),
  ]);
  const rated = ratings.filter((rating) => rating.date >= from && rating.date <= today && rating.rating !== null);
  const sleepOf = new Map(activity.map((day) => [day.date, day.sleepMinutes]));
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const texts = L().energie.links;
  const lines: string[] = [];
  const split = (test: (date: string) => boolean | null, line: (on: string, off: string) => string) => {
    const a = rated.filter((rating) => test(rating.date) === true).map((rating) => rating.rating as number);
    const b = rated.filter((rating) => test(rating.date) === false).map((rating) => rating.rating as number);
    if (a.length < 4 || b.length < 4) return;
    if (Math.abs(mean(a) - mean(b)) < 0.4) return;
    lines.push(line(tenth(mean(a)), tenth(mean(b))));
  };
  if (sessions) split((date) => sessions.has(date), texts.sessions);
  split((date) => {
    const sleep = sleepOf.get(date);
    return sleep ? sleep >= 7 * 60 : null;
  }, texts.sleep);
  return lines;
}
