import { MUSCLE_IDS, type MuscleId } from '@nexus/types';
import { L } from '../i18n';
import { liveLabels } from '../i18n/labels';

// Mel, 2026-10-06 — the muscles in words (in the language in use since
// 2026-11-04), and how a mannequin colours an exercise's
// (components/workouts/MuscleMap.tsx).

export const MUSCLE_LABELS = liveLabels<MuscleId>(MUSCLE_IDS, (muscle) => L().sport.muscles.names[muscle]);

// The usual colouring of an exercise's muscles: primary full, secondary soft.
export function workedColors(
  muscles: { primary: MuscleId[]; secondary: MuscleId[] },
  accent: string,
): Partial<Record<MuscleId, string>> {
  const colors: Partial<Record<MuscleId, string>> = {};
  // 8-digit hex: the accent at ~45 % for the secondary muscles.
  for (const muscle of muscles.secondary) colors[muscle] = `${accent}73`;
  for (const muscle of muscles.primary) colors[muscle] = accent;
  return colors;
}
