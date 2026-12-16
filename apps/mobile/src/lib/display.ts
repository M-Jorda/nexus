import { L, locale } from '../i18n';
import { formatDate, formatNumber } from '../i18n/format';

// Mel, 2026-11-04 — what every screen uses to show days and figures, in the
// language in use (was lib/accueil.ts, French only). Dates are local
// YYYY-MM-DD keys, like todayDateKey().

export { formatNumber };

function parseKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year!, month! - 1, day);
}

function toKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

// Monday → Sunday of the week containing `todayKey`.
export function weekDays(todayKey: string): string[] {
  const today = parseKey(todayKey);
  const offset = (today.getDay() + 6) % 7; // 0 = Monday
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(today);
    day.setDate(today.getDate() - offset + i);
    return toKey(day);
  });
}

// One letter per day, Monday first.
export function weekdayLetters(): readonly string[] {
  return L().common.weekdayLetters;
}

export function dayOfMonth(key: string): number {
  return parseKey(key).getDate();
}

// Signed: "−1,5", "+0,4", "0,0".
export function formatSigned(value: number, decimals = 1): string {
  const rounded = Number(value.toFixed(decimals));
  if (rounded === 0) return formatNumber(0, decimals);
  return rounded > 0 ? `+${formatNumber(rounded, decimals)}` : formatNumber(rounded, decimals);
}

// "7 h 12" (sleep, durations).
export function formatSleep(minutes: number): string {
  const total = Math.round(minutes);
  return L().common.hoursMinutes(Math.floor(total / 60), String(total % 60).padStart(2, '0'));
}

// "jeu. 24 sept." (history rows).
export function shortDayLabel(key: string): string {
  return formatDate(parseKey(key), { weekday: 'short', day: 'numeric', month: 'short' });
}

// "jeu. 24" (compact columns).
export function dayAndDate(key: string): string {
  return formatDate(parseKey(key), { weekday: 'short', day: 'numeric' });
}

// "200 g", "1,5 portion", "2 portions" — singular under 2.
export function formatQuantity(quantity: number, unit: string): string {
  const value = formatNumber(quantity, Number.isInteger(quantity) ? 0 : 1);
  const label = unit === 'portions' ? L().common.portion(quantity >= 2) : quantity >= 2 ? plural(unit) : unit;
  return `${value} ${label}`;
}

// Mel, 2026-11-12 — portions are logged by their word (« barre », « moyen »):
// « 2 barres », « 3 gousses ». Measures (g, ml…) and anything with a figure
// stay as typed.
const MEASURE = /^(g|gr|kg|mg|ml|cl|dl|l|oz|lb|kcal|cal)$/i;
const ENGLISH_SIZES = /^(small|medium|large)$/i;
function plural(unit: string): string {
  const word = unit.trim();
  if (word.length < 2 || MEASURE.test(word) || !/^[\p{L}' -]+$/u.test(word)) return unit;
  if (locale() === 'en') {
    if (ENGLISH_SIZES.test(word) || /s$/i.test(word)) return word;
    if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
    if (/(x|ch|sh|o)$/i.test(word)) return `${word}es`;
    return `${word}s`;
  }
  if (/[sxz]$/i.test(word)) return word;
  if (locale() === 'es') {
    if (/ón$/i.test(word)) return `${word.slice(0, -2)}ones`;
    if (/[^aeiouáéíóú]$/i.test(word)) return `${word}es`;
  }
  return `${word}s`;
}

// "23 sept." (the year added when not the current one) — was in
// lib/training-format.ts, which re-exports it.
export function formatShortDate(dateKey: string, todayKey: string): string {
  const date = parseKey(dateKey);
  const sameYear = date.getFullYear() === parseKey(todayKey).getFullYear();
  return formatDate(
    date,
    sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' },
  );
}
