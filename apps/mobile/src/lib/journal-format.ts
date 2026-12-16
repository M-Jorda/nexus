import { formatDate } from '../i18n/format';

// Mel, 2026-10-06 — « Mardi 6 octobre » (in the language in use).
export function journalDayLabel(date: string): string {
  const label = formatDate(new Date(`${date}T00:00:00Z`), {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}
