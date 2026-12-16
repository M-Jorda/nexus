import type { CoachAlertKind } from '@nexus/types';
import { isOn, type FeatureId } from './index';

// Mel, 2026-11-04 — each coach alert reads one feature's data: it is raised
// only while that feature is on.
const ALERT_FEATURE: Record<CoachAlertKind, FeatureId> = {
  protein_low: 'repas',
  calories_high: 'repas',
  protein_in_deficit: 'repas',
  diet_break: 'repas',
  no_workout: 'sport',
  weight_flat: 'poids',
  pace_fast: 'poids',
  plateau: 'poids',
  milestone_reached: 'poids',
  sleep_short: 'energie',
  sleep_deep_low: 'energie',
  spo2_low: 'energie',
  note_link: 'notes',
  battle: 'cap',
};

export function alertIsOn(kind: CoachAlertKind): boolean {
  return isOn('coach') && isOn(ALERT_FEATURE[kind]);
}
