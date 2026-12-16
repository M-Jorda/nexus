import { L } from '../i18n';
import { formatDate } from '../i18n/format';
// Epic 17 — due-date labels for Mémoire tasks, on the phone's local day.

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return localDateKey(new Date(y, m - 1, d + days));
}

// "Aujourd'hui 18:30", "Demain", "jeu. 2 oct." — null when undated.
export function dueLabel(dueDate: string | null, dueTime: string | null, now = new Date()): string | null {
  if (!dueDate) {
    return null;
  }
  const today = localDateKey(now);
  let day: string;
  if (dueDate === today) {
    day = L().memoire.task.today;
  } else if (dueDate === addDaysKey(today, 1)) {
    day = L().memoire.task.tomorrow;
  } else if (dueDate === addDaysKey(today, -1)) {
    day = L().memoire.yesterday;
  } else {
    const [y, m, d] = dueDate.split('-').map(Number) as [number, number, number];
    day = formatDate(new Date(y, m - 1, d), { weekday: 'short', day: 'numeric', month: 'short' });
  }
  return dueTime ? `${day} ${dueTime}` : day;
}

// Past its day (or, today, past its time).
export function isOverdue(dueDate: string | null, dueTime: string | null, now = new Date()): boolean {
  if (!dueDate) {
    return false;
  }
  const today = localDateKey(now);
  if (dueDate !== today) {
    return dueDate < today;
  }
  return dueTime !== null && dueTime < `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function birthdayLabel(birthday: string): string {
  const [m, d] = birthday.split('-').map(Number) as [number, number];
  return formatDate(new Date(2000, m - 1, d), { day: 'numeric', month: 'long' });
}
