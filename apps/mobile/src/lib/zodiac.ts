import { L } from '../i18n';
// Mel, 2026-10-23 — the zodiac signs in the calendar, something chill: each
// sign's days barely tinted by its element, its drawing faint behind them,
// its name beside the month's. The usual fixed dates.

export type ZodiacElement = 'fire' | 'earth' | 'air' | 'water';

export interface ZodiacSign {
  name: string;
  element: ZodiacElement;
  // The day it starts: [month 1–12, day].
  from: [number, number];
  // Its drawing, strokes in a 24×24 box (drawn, not the ♏ character, which
  // Android may show as a purple emoji).
  path: string;
}

// In the year's order, from January. The elements follow each other in the
// same order, so two neighbouring signs never share a colour.
const SIGNS: ZodiacSign[] = [
  {
    get name() {
      return L().calendrier.zodiac.aquarius;
    },
    element: 'air',
    from: [1, 20],
    path: 'M3 10l3-3 3 3 3-3 3 3 3-3 3 3 M3 17l3-3 3 3 3-3 3 3 3-3 3 3',
  },
  {
    get name() {
      return L().calendrier.zodiac.pisces;
    },
    element: 'water',
    from: [2, 19],
    path: 'M5 3c4 4 4 14 0 18 M19 3c-4 4-4 14 0 18 M4 12h16',
  },
  {
    get name() {
      return L().calendrier.zodiac.aries;
    },
    element: 'fire',
    from: [3, 21],
    path: 'M12 21V10 M12 10C12 5 9.5 3 7 3S3 5 3 7.5 4.5 11 6 11 M12 10c0-5 2.5-7 5-7s4 2 4 4.5-1.5 3.5-3 3.5',
  },
  {
    get name() {
      return L().calendrier.zodiac.taurus;
    },
    element: 'earth',
    from: [4, 20],
    path: 'M7 15a5 5 0 1 0 10 0a5 5 0 1 0-10 0 M4 3c0 4 3.5 7 8 7s8-3 8-7',
  },
  {
    get name() {
      return L().calendrier.zodiac.gemini;
    },
    element: 'air',
    from: [5, 21],
    path: 'M4 3c5 2 11 2 16 0 M4 21c5-2 11-2 16 0 M9 4v16 M15 4v16',
  },
  {
    get name() {
      return L().calendrier.zodiac.cancer;
    },
    element: 'water',
    from: [6, 21],
    path: 'M4 10a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0 M4 10c0-3 3.5-5 8-5s7 1.5 8 3 M15 14a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0 M20 14c0 3-3.5 5-8 5s-7-1.5-8-3',
  },
  {
    get name() {
      return L().calendrier.zodiac.leo;
    },
    element: 'fire',
    from: [7, 23],
    path: 'M3.5 15a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0 M10.5 15c0-4-3-6-3-9a4.5 4.5 0 0 1 9 0c0 4-4 8-4 12 0 2 1.5 3 3 3s3-1 3-2.5',
  },
  {
    get name() {
      return L().calendrier.zodiac.virgo;
    },
    element: 'earth',
    from: [8, 23],
    path: 'M3 6c1 0 2 1 2 2.5V19 M5 9c0-2 1.5-3 3-3s3 1 3 3v10 M11 9c0-2 1.5-3 3-3s3 1 3 3v6c0 3 1.5 5 4 5.5 M17 14.5c2-1.5 4-.5 4 1.5s-2 4-5.5 5',
  },
  {
    get name() {
      return L().calendrier.zodiac.libra;
    },
    element: 'air',
    from: [9, 23],
    path: 'M3 20h18 M3 15h5.5a4 4 0 1 1 7 0H21',
  },
  {
    get name() {
      return L().calendrier.zodiac.scorpio;
    },
    element: 'water',
    from: [10, 23],
    path: 'M3 6c1 0 2 1 2 2.5V19 M5 9c0-2 1.5-3 3-3s3 1 3 3v10 M11 9c0-2 1.5-3 3-3s3 1 3 3v8c0 1.5 1 2 2.5 2H21 M19 17l2.5 2-2.5 2',
  },
  {
    get name() {
      return L().calendrier.zodiac.sagittarius;
    },
    element: 'fire',
    from: [11, 22],
    path: 'M4 20L20 4 M12 4h8v8 M7 11l6 6',
  },
  {
    get name() {
      return L().calendrier.zodiac.capricorn;
    },
    element: 'earth',
    from: [12, 22],
    path: 'M3 5c1.5 0 2.5 1.5 3 3l3 9 3-11c.5-2 3-2 3 0v9c0 3 1 6 3.5 6a2.5 2.5 0 0 0 0-5c-2 0-3 2-4 4',
  },
];

// "2026-10-23" → Scorpion; before the 20 January it is still Capricorne.
export function zodiacSign(key: string): ZodiacSign {
  const [, month, day] = key.split('-').map(Number);
  const started = SIGNS.filter(({ from }) => month > from[0] || (month === from[0] && day >= from[1]));
  return started[started.length - 1] ?? SIGNS[SIGNS.length - 1]!;
}

// The sign the month starts in, and the one starting during it.
export function monthSigns(month: number): [ZodiacSign, ZodiacSign] {
  return [zodiacSign(`2000-${String(month).padStart(2, '0')}-01`), SIGNS.find(({ from }) => from[0] === month)!];
}

const ELEMENT_RGB: Record<ZodiacElement, string> = {
  fire: '232, 116, 59',
  earth: '94, 158, 90',
  air: '217, 180, 47',
  water: '74, 136, 214',
};

// Very light: a day's tint, and the drawing a little stronger behind it.
export function zodiacTint(element: ZodiacElement, scheme: 'light' | 'dark', strength: 'day' | 'drawing'): string {
  const alpha = strength === 'day' ? (scheme === 'dark' ? 0.1 : 0.08) : scheme === 'dark' ? 0.22 : 0.2;
  return `rgba(${ELEMENT_RGB[element]}, ${alpha})`;
}
