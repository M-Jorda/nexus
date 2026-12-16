import { resolveLoadUnit, type ExerciseLoadUnit } from '@nexus/types';
import { L } from '../i18n';
import { formatNumber } from '../i18n/format';
import { setUnit, unit, type WeightUnit } from '../i18n/unit';

// Mel, 2026-11-04 (NEXUS Alpha) — kg or lb, a phone preference next to the
// language. Weights stay in kg everywhere they are kept (database, API,
// Health Connect, AI prompts): only what is shown and typed is converted, so
// switching never touches a weigh-in.

export type { WeightUnit };
export const WEIGHT_UNITS: WeightUnit[] = ['kg', 'lb'];
export const KG_PER_LB = 0.45359237;

// Where the pound is the everyday unit (by the phone's region).
const POUND_REGIONS = new Set(['US', 'LR', 'MM']);

export function phoneWeightUnit(): WeightUnit {
  try {
    const tag = Intl.DateTimeFormat().resolvedOptions().locale;
    const region = /[-_]([A-Z]{2})\b/.exec(tag)?.[1];
    return region && POUND_REGIONS.has(region) ? 'lb' : 'kg';
  } catch {
    return 'kg';
  }
}

export const isWeightUnit = (value: unknown): value is WeightUnit => value === 'kg' || value === 'lb';

setUnit(phoneWeightUnit());

export const weightUnit = unit;

// Called by the locale store only (it re-renders the app after).
export const setWeightUnit = setUnit;

// Story 32.1: an exercise may show its loads in its own unit. Everything below
// reads the unit in use, so the exercise's unit is lent for one synchronous
// call (display or parse); storage stays kg. The rule lives in @nexus/types.
export function withLoadUnit<T>(exerciseUnit: ExerciseLoadUnit | null | undefined, run: () => T): T {
  const app = unit();
  const wanted = resolveLoadUnit(exerciseUnit ? { loadUnit: exerciseUnit } : null, app);
  if (wanted === app) return run();
  setUnit(wanted);
  try {
    return run();
  } finally {
    setUnit(app);
  }
}

// A weight in kg, in the unit shown.
export const toUnit = (kg: number): number => (unit() === 'lb' ? kg / KG_PER_LB : kg);
// A load (sport) in the unit shown: lb to 0.1, so a load typed in lb (kept in
// kg to 0.01) reads back as typed — 45 lb → 20,41 kg → 45 lb.
export const toLoad = (kg: number): number => (unit() === 'lb' ? Math.round(toUnit(kg) * 10) / 10 : kg);
// A load as read, with as many decimals as it needs (« 82,5 », « 1,25 »,
// « 100 »), in the unit shown.
export function loadText(kg: number): string {
  const value = Math.round(toLoad(kg) * 100) / 100;
  const tenths = Math.round(value * 10);
  return formatNumber(value, value === Math.round(value) ? 0 : Math.abs(tenths - value * 10) < 1e-6 ? 1 : 2);
}
// « 82,5 kg » / « 180 lb ».
export const formatLoad = (kg: number): string => `${loadText(kg)} ${unit()}`;

// A typed weight, back to kg (2 decimals, as weigh-ins are kept).
export const fromUnit = (value: number): number =>
  unit() === 'lb' ? Math.round(value * KG_PER_LB * 100) / 100 : value;

// Body weights: kg to at most 2 decimals, dropping a single trailing zero
// (78.50 → 78,5 ; 78.00 → 78,0); lb to 1 decimal (a kg to 2 decimals is
// already finer than 0.1 lb). The decimal sign of the language, no grouping
// (the text goes back into fields).
export function formatKg(kg: number): string {
  const text = unit() === 'lb' ? toUnit(kg).toFixed(1) : kg.toFixed(2).replace(/0$/, '');
  return text.replace('.', L().common.decimal);
}

// « 78,5 kg » / « 173.1 lb ».
export const formatWeight = (kg: number): string => `${formatKg(kg)} ${unit()}`;

// Rounded to `decimals`, with grouping (tiles, labels).
export const weightNumber = (kg: number, decimals = 1): string => formatNumber(toUnit(kg), decimals);

// A typed weight ("78,45" or "172.5") in the unit shown, as kg: at most 2
// decimals, and the same (0, 500] kg bound as the server. Null if invalid.
export function parseWeightKg(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+([.,]\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  const value = fromUnit(Number(trimmed.replace(',', '.')));
  return value > 0 && value <= 500 ? value : null;
}
