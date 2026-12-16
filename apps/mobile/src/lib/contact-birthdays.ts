import type { Person } from '@nexus/types';

// Mel, 2026-09-29: the contacts' birthdays (expo-contacts) and, since
// 2026-09-30, the birthday events of the phone's calendars (expo-calendar)
// become People with a birthday.

export interface ContactBirthday {
  name: string;
  // "MM-DD", as Person.birthday.
  birthday: string;
}

export interface BirthdayImportPlan {
  create: ContactBirthday[];
  // An existing person without a birthday gets the contact's.
  update: Array<{ person: Person; birthday: string }>;
  // Already known with a birthday: never overwritten.
  unchanged: number;
}

const fold = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/\s+/g, ' ');

export function toBirthdayKey(date: { month: number; day: number } | null | undefined): string | null {
  if (!date || !Number.isInteger(date.month) || !Number.isInteger(date.day)) return null;
  if (date.month < 1 || date.month > 12 || date.day < 1 || date.day > 31) return null;
  return `${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
}

// Matched by name, accents and case aside; one per name.
export function planBirthdayImport(contacts: ContactBirthday[], people: Person[]): BirthdayImportPlan {
  const byName = new Map(people.map((person) => [fold(person.name), person]));
  const seen = new Set<string>();
  const plan: BirthdayImportPlan = { create: [], update: [], unchanged: 0 };
  for (const contact of contacts) {
    const key = fold(contact.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const person = byName.get(key);
    if (!person) plan.create.push(contact);
    else if (person.birthday) plan.unchanged += 1;
    else plan.update.push({ person, birthday: contact.birthday });
  }
  return plan;
}

// A raw Android contact date ("--03-14", "1990-03-14", "1990-03-14T00:00…",
// "19900314", "14/03/1990"…) as "MM-DD"; null when unreadable.
export function parseRawBirthday(raw: string | null | undefined): string | null {
  const value = raw?.trim() ?? '';
  let match = /^--(\d{2})-?(\d{2})/.exec(value) ?? /^\d{4}-(\d{2})-(\d{2})/.exec(value);
  if (match) return toBirthdayKey({ month: Number(match[1]), day: Number(match[2]) });
  match = /^\d{4}(\d{2})(\d{2})$/.exec(value);
  if (match) return toBirthdayKey({ month: Number(match[1]), day: Number(match[2]) });
  // French order: day first.
  match = /^(\d{1,2})[/.](\d{1,2})(?:[/.]\d{2,4})?$/.exec(value);
  if (match) return toBirthdayKey({ month: Number(match[2]), day: Number(match[1]) });
  return null;
}

// Null when the contacts permission is refused. The legacy API: the new one
// has no birthday field on Android and throws on the whole address book
// for a single date it can't parse (expo-contacts 56); the legacy one skips
// it, and its raw dates cover the formats it doesn't read.
export async function readContactBirthdays(): Promise<ContactBirthday[] | null> {
  const Contacts = await import('expo-contacts/legacy');
  const { granted } = await Contacts.requestPermissionsAsync();
  if (!granted) return null;
  const { data } = await Contacts.getContactsAsync({ fields: [Contacts.Fields.Name, Contacts.Fields.Birthday] });
  const result: ContactBirthday[] = [];
  for (const contact of data) {
    const name = contact.name?.trim();
    // Legacy months are 0-based (java.util.Calendar).
    let birthday = contact.birthday
      ? toBirthdayKey({ month: contact.birthday.month + 1, day: contact.birthday.day })
      : null;
    if (!birthday) {
      const raw = (contact as { rawDates?: Array<{ type?: string; value?: string }> }).rawDates;
      birthday = parseRawBirthday(raw?.find((date) => date.type === 'birthday')?.value);
    }
    if (name && birthday) result.push({ name, birthday });
  }
  return result;
}

// Mel, 2026-09-30: most birthdays are events in Google Calendar ("X's
// birthday", "Anniversaire de X", "Cumpleaños de X"), not dates on the contacts. The person's
// name from such a title; null for any other event or a nameless one.
const TITLE_PATTERNS = [
  /^(.+?)[’']+s birthday$/i,
  /^anniv(?:ersaire)?(?:[.’']\s*|\s+)(?:de\s+|d[’'])?(.+)$/i,
  /^(.+?)\s*[-–:]?\s+anniv(?:ersaire)?\.?$/i,
  // Spanish: "Cumpleaños de X", "X cumple".
  /^cumple(?:años)?\s+(?:de\s+)?(.+)$/i,
  /^(.+?)\s*[-–:]?\s+cumple(?:años)?$/i,
];

export function birthdayNameFromTitle(title: string | null | undefined): string | null {
  const text = title?.trim().replace(/\s*[!🎂🎉🎈]+$/u, '') ?? '';
  for (const pattern of TITLE_PATTERNS) {
    const name = pattern
      .exec(text)?.[1]
      ?.trim()
      .replace(/^[’']+|[’']+$/g, '');
    if (name && !/^(happy|joyeux|mon|ma|notre|feliz|mi)\b/i.test(name)) return name;
  }
  return null;
}

// Its day as "MM-DD": an all-day event is stored at midnight UTC.
export function eventBirthdayKey(start: Date | string, allDay: boolean): string | null {
  const date = typeof start === 'string' ? new Date(start) : start;
  if (Number.isNaN(date.getTime())) return null;
  return allDay
    ? toBirthdayKey({ month: date.getUTCMonth() + 1, day: date.getUTCDate() })
    : toBirthdayKey({ month: date.getMonth() + 1, day: date.getDate() });
}

// The birthday events of every calendar on the phone, from last year to next
// (a yearly one shows each year, a one-off one once). Null when the calendar
// permission is refused. Read only (READ_CALENDAR).
export async function readCalendarBirthdays(): Promise<ContactBirthday[] | null> {
  const Calendar = await import('expo-calendar');
  const { granted } = await Calendar.requestCalendarPermissions();
  if (!granted) return null;
  const calendars = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
  if (calendars.length === 0) return [];
  const now = Date.now();
  const events = await Calendar.listEvents(
    calendars.map((calendar) => calendar.id),
    new Date(now - 366 * 86_400_000),
    new Date(now + 366 * 86_400_000),
  );
  const result: ContactBirthday[] = [];
  for (const event of events) {
    const name = birthdayNameFromTitle(event.title);
    const birthday = event.startDate ? eventBirthdayKey(event.startDate, event.allDay) : null;
    if (name && birthday) result.push({ name, birthday });
  }
  return result;
}
