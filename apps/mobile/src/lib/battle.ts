import type { BattlePace } from '@nexus/types';
import { addDaysKey } from './week';
import { L } from '../i18n';
import { dayKeyDate, formatDate } from '../i18n/format';
import { liveLabels } from '../i18n/labels';

// Epic 23 — La Voie, le Feu: labels shared by the Accueil tile and the screen.
export const PACE_LABEL = liveLabels<BattlePace>(['ahead', 'on_track', 'behind'], (pace) => L().cap.battle.pace[pace]);

export function daysLeftLabel(daysLeft: number): string {
  if (daysLeft < 0) return L().cap.battle.passed;
  if (daysLeft === 0) return L().cap.battle.today;
  return L().cap.battle.daysLeft(daysLeft);
}

// "vendredi 31 octobre"
export function longDay(key: string): string {
  return formatDate(dayKeyDate(key), { weekday: 'long', day: 'numeric', month: 'long' });
}

// Deadline presets for a new battle, from today's key.
export function deadlinePresets(today: string): Array<{ label: string; key: string }> {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const endOf = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return [
    { label: L().cap.battle.in2Weeks, key: addDaysKey(today, 14) },
    { label: L().cap.battle.endOfMonth, key: endOf(y, m) },
    { label: L().cap.battle.in1Month, key: addDaysKey(today, 30) },
    { label: L().cap.battle.endOfNextMonth, key: endOf(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1) },
  ].filter((preset, index, all) => preset.key > today && all.findIndex((p) => p.key === preset.key) === index);
}
