import { aiVisionJson, type AiAnswerer } from '../ai/ai-json';
import { BODY_FIELDS, plausible, type BodyField, type BodyValues } from './body-rules';

// Mel, 2026-11-03 — the Renpho app doesn't export a CSV: it shares an image
// (a screenshot or its « Partager » card of one weigh-in). The AI reads the
// numbers on it — Claude through the PC, else Gemini from the phone — and
// Mel checks them before they are kept (body-composition.ts).

export interface RenphoReading {
  date: string;
  at: string;
  // The image showed no date: today was assumed.
  dateGuessed: boolean;
  values: BodyValues;
  by: AiAnswerer;
}

const SYSTEM =
  'You read the measures shown on a screenshot of a smart body-composition scale app (Renpho) for a French user. You copy the numbers exactly as displayed and never compute or guess a value that is not on the image.';

const FIELD_HINTS: Record<BodyField, string> = {
  weightKg: 'body weight in kg (Poids / Weight)',
  bmi: 'BMI (IMC)',
  fatPct: 'body fat % (Graisse corporelle / Masse grasse / Body Fat)',
  fatFreeKg: 'fat-free body weight in kg (Masse sans graisse / Masse maigre / Fat-free Body Weight)',
  subcutaneousFatPct: 'subcutaneous fat % (Graisse sous-cutanée)',
  visceralFat: 'visceral fat index (Graisse viscérale), a plain number',
  waterPct: 'body water % (Eau corporelle / Body Water)',
  skeletalMusclePct: 'skeletal muscle % (Muscle squelettique / Skeletal Muscle)',
  muscleKg: 'muscle mass in kg (Masse musculaire / Muscle Mass)',
  boneKg: 'bone mass in kg (Masse osseuse / Bone Mass)',
  proteinPct: 'protein % (Protéines / Protein)',
  bmrKcal: 'basal metabolic rate in kcal (Métabolisme de base / BMR)',
  metabolicAge: 'metabolic age in years (Âge métabolique / Metabolic Age)',
};

// A scale's screen, as the AI reads it. Every measure is required (null
// when absent): with optional ones, Gemini's light model stopped after the
// weight (tried 2026-11-03 on a screen of 13). The date comes in parts and
// the year is settled here: asked for a full date, it put « 2 nov. » in 2025.
const SCHEMA = {
  type: 'OBJECT',
  properties: {
    isScale: { type: 'BOOLEAN' },
    day: { type: 'INTEGER' },
    month: { type: 'INTEGER' },
    year: { type: 'INTEGER' },
    time: { type: 'STRING' },
    ...Object.fromEntries(BODY_FIELDS.map((field) => [field, { type: 'NUMBER', nullable: true }])),
  },
  required: ['isScale', 'day', 'month', 'year', 'time', ...BODY_FIELDS],
};

const PROMPT = `This image may come from the Renpho scale app.

isScale — true only if it shows body measures from a scale.
day, month, year — the measure's date as shown (year 0 when the image shows no year; all 0 when no date is shown).
time — the measure's time as HH:MM (24 h); "" if none is shown.
Then every measure below, one by one: its number as shown (a French decimal comma is a dot, « 1 789 » is 1789), or null when it is not on the image:
${BODY_FIELDS.map((field) => `${field} — ${FIELD_HINTS[field]}`).join('\n')}
Weights shown in lb or st: convert to kg. Ignore changes since the last weigh-in (the small ± numbers), goals and ranges.`;

const pad = (value: number) => String(value).padStart(2, '0');

function localKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// null: not a scale's screen, or nothing readable on it.
export async function readRenphoImage(image: { base64: string; mimeType: string }): Promise<RenphoReading | null> {
  const { value, by } = await aiVisionJson(PROMPT, SYSTEM, SCHEMA, image);
  return scaleReading(value, by);
}

// The measure's day: as shown, else the latest such day not after today
// (no year on the image), else today.
function measureDay(raw: Record<string, unknown>, now: Date): string | null {
  const int = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) ? value : 0);
  const day = int(raw.day);
  const month = int(raw.month);
  let year = int(raw.year);
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  if (year > 0 && year < 100) year += 2000;
  const today = localKey(now);
  if (year === 0) {
    year = now.getFullYear();
    if (`${year}-${pad(month)}-${pad(day)}` > today) year -= 1;
  }
  const key = `${year}-${pad(month)}-${pad(day)}`;
  const date = new Date(`${key}T12:00:00`);
  if (Number.isNaN(date.getTime()) || date.getDate() !== day || key > today || year < 2000) return null;
  return key;
}

// The AI's reading checked: plausible values only, a date never after today.
export function scaleReading(value: unknown, by: AiAnswerer, now = new Date()): RenphoReading | null {
  const raw = (value ?? {}) as Record<string, unknown>;
  if (raw.isScale !== true) return null;
  const values: BodyValues = {};
  for (const field of BODY_FIELDS) {
    const number = raw[field];
    if (typeof number === 'number' && plausible(field, number)) values[field] = Math.round(number * 10) / 10;
  }
  if (Object.keys(values).length === 0) return null;

  const shown = measureDay(raw, now);
  const date = shown ?? localKey(now);
  const time = typeof raw.time === 'string' && /^\d{1,2}:\d{2}$/.test(raw.time.trim()) ? raw.time.trim() : null;
  const at = time
    ? `${date}T${time.padStart(5, '0')}`
    : shown
      ? `${date}T12:00`
      : `${date}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return { date, at, dateGuessed: !shown, values, by };
}
