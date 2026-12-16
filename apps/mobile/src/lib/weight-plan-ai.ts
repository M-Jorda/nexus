import type { PersonalInfo, WeightGoal } from '@nexus/types';
import { aiJson } from '../ai/ai-json';
import { defaultMajor } from './weight-goals';
import { inAppLanguage } from '../i18n/ai-language';

// Mel, 2026-10-06 — a final weight goal, cut into dated milestones by the AI
// (Claude through the PC, else Gemini): its verdict on the pace (a dangerous
// one is still cut, with a warning), and the milestones — checked here so a
// wrong answer can't make an incoherent plan.

export type PlanFeasibility = 'safe' | 'fast' | 'dangerous' | 'impossible';

export interface WeightPlan {
  feasibility: PlanFeasibility;
  message: string;
  steps: WeightGoal[];
}

// Same cap as the server's weightGoals (user-schema.ts).
const MAX_STEPS = 12;

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    feasibility: { type: 'STRING', enum: ['safe', 'fast', 'dangerous', 'impossible'] },
    message: { type: 'STRING' },
    steps: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { date: { type: 'STRING' }, weightKg: { type: 'NUMBER' } },
        required: ['date', 'weightKg'],
      },
    },
  },
  required: ['feasibility', 'message', 'steps'],
};

const SYSTEM = `Tu es le coach nutrition de Mel, dans son application NEXUS. Tu écris en français, en tutoyant, franc et bienveillant.
Repères de rythme : perdre jusqu'à 0,5 à 1 % du poids par semaine est sain ("safe") ; un peu au-delà, c'est "fast" (faisable, à surveiller : fatigue, muscle perdu) ; au-delà d'environ 1,5 % par semaine, ou un déficit qui ferait manger moins que le métabolisme de base, c'est "dangerous" ; "impossible" seulement si c'est physiquement hors d'atteinte (ou une date déjà passée). Pour une prise de poids, raisonne de même (0,25 à 0,5 % par semaine).
Même "dangerous", découpe quand même, et dis clairement dans "message" que tu ne le recommandes pas et ce que tu proposerais à la place (une date plus lointaine). Le genre de Mel n'est pas précisé : aucun accord masculin ou féminin qui se rapporte à Mel.`;

function ageFrom(dateOfBirth: string | null | undefined, today: string): number | null {
  if (!dateOfBirth) return null;
  const years = Number(today.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  return today.slice(5) < dateOfBirth.slice(5) ? years - 1 : years;
}

export async function planWeightGoal(input: {
  currentKg: number;
  targetKg: number;
  targetDate: string;
  today: string;
  info: PersonalInfo | null | undefined;
  paceKgPerWeek: number | null;
}): Promise<WeightPlan> {
  const { currentKg, targetKg, targetDate, today, info } = input;
  const age = ageFrom(info?.dateOfBirth, today);
  const { value } = await aiJson(
    `Aujourd'hui : ${today}. Poids actuel : ${currentKg} kg. Objectif : ${targetKg} kg le ${targetDate}.
Profil : ${
      [
        info?.sex ? `sexe ${info.sex}` : null,
        info?.heightCm ? `${info.heightCm} cm` : null,
        age !== null ? `${age} ans` : null,
        info?.bmrKcal ? `métabolisme de base ${info.bmrKcal} kcal/j` : null,
        input.paceKgPerWeek !== null ? `rythme des 4 dernières semaines ${input.paceKgPerWeek} kg/sem` : null,
      ]
        .filter(Boolean)
        .join(', ') || 'inconnu'
    }.

Juge ce rythme ("feasibility") et explique-le en 2 ou 3 phrases ("message", avec le rythme en kg par semaine). Puis découpe le chemin en étapes ("steps") : en général une par mois (plus pour un objectif lointain, au plus ${MAX_STEPS}), chacune avec une date YYYY-MM-DD entre demain et le ${targetDate} et le poids visé ce jour-là, la dernière étant ${targetKg} kg le ${targetDate}. Un rythme un peu plus rapide au début est réaliste. "impossible" : aucune étape.`,
    // Mel, 2026-11-25: « Tu écris en français » in the app's language.
    inAppLanguage(SYSTEM),
    SCHEMA,
  );
  const answer = (value ?? {}) as { feasibility?: unknown; message?: unknown; steps?: unknown };
  const feasibility: PlanFeasibility = (['safe', 'fast', 'dangerous', 'impossible'] as const).includes(
    answer.feasibility as PlanFeasibility,
  )
    ? (answer.feasibility as PlanFeasibility)
    : 'fast';
  const message = typeof answer.message === 'string' ? answer.message.trim() : '';
  if (feasibility === 'impossible') return { feasibility, message, steps: [] };

  // Within the window, toward the goal, one per date, in order.
  const low = Math.min(currentKg, targetKg);
  const high = Math.max(currentKg, targetKg);
  const byDate = new Map<string, number>();
  for (const step of Array.isArray(answer.steps) ? (answer.steps as Array<Record<string, unknown>>) : []) {
    const date = typeof step.date === 'string' ? step.date : '';
    const kg = typeof step.weightKg === 'number' ? Math.round(step.weightKg * 10) / 10 : NaN;
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date > today && date < targetDate && kg >= low && kg <= high) {
      byDate.set(date, kg);
    }
  }
  const losing = targetKg < currentKg;
  const steps: WeightGoal[] = [];
  let last = currentKg;
  for (const [date, kg] of [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    // Never back the other way.
    if (losing ? kg > last : kg < last) continue;
    steps.push({ date, weightKg: kg });
    last = kg;
  }
  // The goal itself always closes the plan.
  const kept = steps.slice(-(MAX_STEPS - 1));
  kept.push({ date: targetDate, weightKg: Math.round(targetKg * 10) / 10 });
  // Mel, 2026-10-10: minor and major milestones, by their place.
  return {
    feasibility,
    message,
    steps: kept.map((step, index) => ({ ...step, major: defaultMajor(index, kept.length) })),
  };
}
