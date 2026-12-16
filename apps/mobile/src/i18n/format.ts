import { localeTag } from './index';

// Mel, 2026-11-04 — numbers and dates in the language in use, in place of the
// 'fr-FR' written everywhere. Formatters are built once per language and
// option set (building an Intl formatter is the costly part, using it isn't).

const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();

function numberFormat(decimals: number): Intl.NumberFormat {
  const key = `${localeTag()}|${decimals}`;
  let format = numberFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(localeTag(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    numberFormats.set(key, format);
  }
  return format;
}

// A number with `decimals` digits after the separator, and a real minus sign.
export function formatNumber(value: number, decimals = 0): string {
  const text = numberFormat(decimals).format(Math.abs(value));
  return value < 0 && /[1-9]/.test(text) ? `−${text}` : text;
}

export function formatDate(date: Date | string | number, options: Intl.DateTimeFormatOptions): string {
  const key = `${localeTag()}|${JSON.stringify(options)}`;
  let format = dateFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(localeTag(), options);
    dateFormats.set(key, format);
  }
  return format.format(typeof date === 'object' ? date : new Date(date));
}

// A day key (YYYY-MM-DD) as a local date at noon, safe from time zones.
export function dayKeyDate(key: string): Date {
  return new Date(`${key}T12:00:00`);
}
