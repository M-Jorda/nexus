import { formatDate } from '../i18n/format';
// Mel, 2026-09-26 — week navigation (Nutrition week strip, Accueil steps),
// on "YYYY-MM-DD" keys, Monday-first.

export function addDaysKey(key: string, days: number): string {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function mondayOfKey(key: string): string {
  const weekday = (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDaysKey(key, -weekday);
}

export function weekKeys(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysKey(monday, i));
}

// "22 – 28 sept." / "29 sept. – 5 oct." (in the language in use)
export function weekLabel(monday: string): string {
  const sunday = addDaysKey(monday, 6);
  const format = (key: string, withMonth: boolean) =>
    formatDate(`${key}T00:00:00Z`, {
      timeZone: 'UTC',
      day: 'numeric',
      ...(withMonth ? { month: 'short' } : {}),
    });
  const sameMonth = monday.slice(0, 7) === sunday.slice(0, 7);
  return `${format(monday, !sameMonth)} – ${format(sunday, true)}`;
}
