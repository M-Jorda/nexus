import { L } from '../i18n';
// Locale-specific display formatting is always client-side (architecture.md)
// — the API only ever sends ISO 8601 UTC strings.
export function formatEntryTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

// The user's *local* calendar day (YYYY-MM-DD). It must not be
// `toISOString().slice(0, 10)`: that's the UTC day, which for a positive UTC
// offset would misfile a just-after-midnight check-in under the previous day.
export function todayDateKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Mel, 2026-10-10 — « rentré après minuit… ma journée n'était pas finie »: the
// day lived ends at 05:00 (as the API's livedParisDate) — the evening examen,
// its plan and the Terre. Meals, steps and the calendar keep midnight.
export const LIVED_DAY_ENDS_HOUR = 5;

export function livedDayKey(now = new Date()): string {
  const lived = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() - LIVED_DAY_ENDS_HOUR);
  return `${lived.getFullYear()}-${String(lived.getMonth() + 1).padStart(2, '0')}-${String(lived.getDate()).padStart(2, '0')}`;
}

// Mel, 2026-11-04: weights in kg or lb (lib/units.ts), re-exported here for
// the screens that already took them from this file.
export { formatKg, parseWeightKg } from './units';

// A waist in cm (never converted): at most 2 decimals, a single trailing zero
// dropped, the language's decimal sign.
export function formatCm(cm: number): string {
  return cm.toFixed(2).replace(/0$/, '').replace('.', L().common.decimal);
}

// Mel, 2026-10-04 — the waist, optional: '' → null (valid), else 20–300 cm;
// undefined when typed but impossible.
export function parseWaistCm(input: string): number | null | undefined {
  const trimmed = input.trim().replace(',', '.');
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) && value >= 20 && value <= 300 ? Math.round(value * 10) / 10 : undefined;
}

// A date's local day key (YYYY-MM-DD) — was in lib/void-day.ts.
export function localDayKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
