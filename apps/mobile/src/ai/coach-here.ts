import {
  COACH_INSTRUCTION,
  COACH_REVIEW_SCHEMA,
  parseCoachReview,
  personalize,
  weekDays,
  type CoachReviewText,
  type WeeklyReview,
} from '@nexus/types';
import { database } from '../offline/database';
import { readProfile } from '../offline/profile-store';
import { todayDateKey } from '../lib/format';
import { mondayOfKey } from '../lib/week';
import { myFirstName } from '../lib/user-name';
import { coachWeekParts } from '../features/coach-week';
import { geminiJson } from './gemini-direct';
import { inAppLanguage } from '../i18n/ai-language';

// Mel, 2026-10-12 — « hors-ligne du serveur, Gemini peut tout faire »: the
// Sunday review when the PC can't write it — from the phone's own numbers
// (sessions, meals, notes, tasks, examens, steps, weigh-ins), in the coach's
// voice (@nexus/types coach-ai.ts). Kept on the phone for its week; the
// PC's own review, when there is one, is shown instead (coach.tsx).

const KEY = 'coach.review.phone';

export interface PhoneReview {
  weekStart: string;
  review: CoachReviewText;
  // Mel, 2026-10-12: the step goal's proposed change, as the PC's review.
  adjust?: WeeklyReview['adjust'];
}

export async function phoneReview(): Promise<PhoneReview | null> {
  try {
    const raw = await database.localStorage.get<string>(KEY);
    const value = raw ? (JSON.parse(raw) as PhoneReview) : null;
    return value && value.weekStart === mondayOfKey(todayDateKey()) ? value : null;
  } catch {
    return null;
  }
}

const dayMs = (key: string) => new Date(`${key}T00:00:00`).getTime();

// Mel, 2026-11-04 — the week's numbers, each feature that is on bringing its
// own lines (src/features/coach-week.ts).
async function weekNumbers(weekStart: string): Promise<{ text: string; adjust: WeeklyReview['adjust'] }> {
  const days = weekDays(weekStart);
  const [profile, firstName] = await Promise.all([readProfile(), myFirstName()]);
  const parts = await coachWeekParts({ start: weekStart, days, since: dayMs(weekStart), profile, firstName });
  const adjust = parts.find((part) => part.adjust)?.adjust ?? null;
  const text = `Semaine du ${weekStart} au ${days[6]!}.
${parts.flatMap((part) => part.lines).join('\n')}
`;
  return { text, adjust };
}

export async function weeklyReviewHere(): Promise<PhoneReview> {
  const weekStart = mondayOfKey(todayDateKey());
  const { text, adjust } = await weekNumbers(weekStart);
  const value = await geminiJson(
    `${text}

Écris le bilan de la semaine : title (accrocheur), wins (2 à 3 réussites chiffrées), improve (1 point à travailler, chiffré), tip (1 conseil concret pour la semaine prochaine), motivation (1 phrase qui donne envie d'attaquer la semaine).`,
    inAppLanguage(personalize(COACH_INSTRUCTION, await myFirstName())),
    COACH_REVIEW_SCHEMA,
    { temperature: 0.5 },
  );
  const review = parseCoachReview(value);
  if (!review) throw new Error('Bilan illisible');
  const kept = { weekStart, review, adjust };
  try {
    await database.localStorage.set(KEY, JSON.stringify(kept));
  } catch {
    // Shown this once; written again on the next open.
  }
  return kept;
}
