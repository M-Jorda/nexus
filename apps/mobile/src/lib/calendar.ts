import { formatDate } from '../i18n/format';

// Pure date helpers for the month-grid calendar (Story 7.4). No calendar
// library is used in this repo (see apps/mobile/AGENTS.md) — the grid is
// built by hand from RN primitives, so these helpers only need to produce
// plain Date/string values for CalendarMonthGrid and the calendar screen.
//
// All computations use local Date getters (getFullYear/getMonth/getDate),
// never toISOString()/UTC getters — same rationale as todayDateKey() in
// src/lib/format.ts: a UTC-based day key would misfile events near midnight
// for users with a positive UTC offset.

export function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

export function addMonths(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1);
}

export function monthLabel(date: Date): string {
  const label = formatDate(date, { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function dayLabel(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const label = formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// "Lun", "Mon", "Lun": Monday first (2024-01-01 was a Monday), in the language in use.
export function weekdayLabels(): string[] {
  return Array.from({ length: 7 }, (_, index) => {
    const name = formatDate(new Date(2024, 0, 1 + index), { weekday: 'short' }).replace(/\.$/, '');
    return name.charAt(0).toUpperCase() + name.slice(1);
  });
}

interface MonthCell {
  date: Date;
  dateKey: string;
  inCurrentMonth: boolean;
}

// Monday-first 6x7 grid covering the full month, padded with the trailing
// days of the previous/next month so every row has 7 cells.
export function buildMonthMatrix(monthDate: Date): MonthCell[] {
  const first = startOfMonth(monthDate);
  const last = endOfMonth(monthDate);
  // Date#getDay(): 0=Sun..6=Sat. Shifted so 0=Mon..6=Sun (French week start).
  const firstWeekday = (first.getDay() + 6) % 7;
  const daysInMonth = last.getDate();
  const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;

  const cells: MonthCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const dayOffset = i - firstWeekday + 1;
    const cellDate = new Date(monthDate.getFullYear(), monthDate.getMonth(), dayOffset);
    cells.push({
      date: cellDate,
      dateKey: dateKey(cellDate),
      inCurrentMonth: cellDate.getMonth() === monthDate.getMonth(),
    });
  }
  return cells;
}
