// SDK 54+: the classic functions live in /legacy.
import * as FileSystem from 'expo-file-system/legacy';
import { aiVisionJson, type AiAnswer } from '../ai/ai-json';
import { L } from '../i18n';

// Mel, 2026-10-05 — a dish Mel didn't cook (a restaurant, a takeaway), from a
// photo and, when given, its name and the menu's composition: the AI lists
// its parts with grams, nutrition and a confidence; Mel adjusts before it is
// saved as one meal marked « estimé ». A photo can't weigh: the point is an
// honest estimate, easy to correct.

export type Confidence = 'high' | 'medium' | 'low';

export interface DishItem {
  name: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  confidence: Confidence;
}

export interface DishEstimate {
  dish: string;
  items: DishItem[];
  note: string;
}

// Read when asked, in the language in use.
function system(): string {
  return `You are a precise nutritionist estimating restaurant and takeaway dishes from photos, for a user who speaks ${L().common.aiLanguage}. You never hide uncertainty.`;
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    dish: { type: 'STRING' },
    note: { type: 'STRING' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          grams: { type: 'NUMBER' },
          calories: { type: 'NUMBER' },
          protein: { type: 'NUMBER' },
          carbs: { type: 'NUMBER' },
          fat: { type: 'NUMBER' },
          confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
        },
        required: ['name', 'grams', 'calories', 'protein', 'carbs', 'fat', 'confidence'],
      },
    },
  },
  required: ['dish', 'note', 'items'],
};

const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0);

export async function estimateDish(
  photoUri: string,
  hints: { name?: string; composition?: string },
): Promise<AiAnswer<DishEstimate>> {
  const base64 = await FileSystem.readAsStringAsync(photoUri, { encoding: FileSystem.EncodingType.Base64 });
  const given = [
    hints.name?.trim() ? `Name on the menu: ${hints.name.trim()}` : '',
    hints.composition?.trim() ? `Composition on the menu: ${hints.composition.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  const { value, by } = await aiVisionJson(
    `This photo shows a dish not cooked at home (a restaurant or a takeaway).
${given || 'No menu text was given.'}

Estimate it: dish — its name in ${L().common.aiLanguage} (the menu's when given); items — its parts as eaten (in ${L().common.aiLanguage}), each with the grams on the plate and the calories, protein, carbs and fat for those grams, and a confidence (high: clearly visible and typical; medium; low: hidden or guessed). Base the recipes on typical restaurant cooking, richer than home cooking. List hidden fats as their own items (cooking oil, butter, cream, dressing, sauce) with a low confidence. When the menu text is given, trust it for what's in the dish and use the photo for the portions. note — one ${L().common.aiLanguage} sentence on what is most uncertain.`,
    system(),
    SCHEMA,
    { base64, mimeType: 'image/jpeg' },
  );
  const raw = value as { dish?: unknown; note?: unknown; items?: unknown } | null;
  const items = (Array.isArray(raw?.items) ? raw.items : [])
    .map((item: Partial<DishItem>) => ({
      name: typeof item.name === 'string' ? item.name.trim() : '',
      grams: Math.round(num(item.grams)),
      calories: Math.round(num(item.calories)),
      protein: num(item.protein),
      carbs: num(item.carbs),
      fat: num(item.fat),
      confidence: item.confidence === 'high' || item.confidence === 'low' ? item.confidence : ('medium' as Confidence),
    }))
    .filter((item) => item.name && item.grams > 0);
  if (items.length === 0) throw new Error(L().repas.photo.nothingFound);
  return {
    value: {
      dish:
        typeof raw?.dish === 'string' && raw.dish.trim() ? raw.dish.trim() : hints.name?.trim() || L().repas.photo.dish,
      items,
      note: typeof raw?.note === 'string' ? raw.note : '',
    },
    by,
  };
}

// An item at other grams: its nutrition follows in proportion.
export function scaleItem(item: DishItem, grams: number): DishItem {
  const ratio = item.grams > 0 ? grams / item.grams : 0;
  return {
    ...item,
    grams,
    calories: Math.round(item.calories * ratio),
    protein: item.protein * ratio,
    carbs: item.carbs * ratio,
    fat: item.fat * ratio,
  };
}

export function totals(items: DishItem[]): Omit<DishItem, 'name' | 'confidence'> {
  return items.reduce(
    (sum, item) => ({
      grams: sum.grams + item.grams,
      calories: sum.calories + item.calories,
      protein: sum.protein + item.protein,
      carbs: sum.carbs + item.carbs,
      fat: sum.fat + item.fat,
    }),
    { grams: 0, calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
}
