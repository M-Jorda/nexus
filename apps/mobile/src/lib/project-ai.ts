import { promptName, type Battle } from '@nexus/types';
import { aiJson } from '../ai/ai-json';
import { myFirstName } from './user-name';
import { answerIn } from '../i18n/ai-language';

// Mel, 2026-10-10 — Cap, « Mes projets »: stuck on a project, the AI offers
// the next small action — one, concrete, 15 minutes at most — to add as a
// step.
export async function nextSmallAction(project: Battle): Promise<{ action: string; why: string } | null> {
  const who = promptName(await myFirstName());
  const steps = project.tasks.map((task) => `${task.done ? '[fait]' : '[à faire]'} ${task.title}`).join('\n');
  const { value } = await aiJson(
    `Projet de ${who} : « ${project.title} »${project.why ? ` — pourquoi : ${project.why}` : ''}.
Échéance dans ${project.daysLeft} jour(s). Étapes :
${steps || '(aucune encore)'}

${who} bloque. Propose UNE prochaine petite action : concrète, faisable en 15 minutes au plus, qui fait avancer le projet aujourd'hui (pas une étape déjà listée). "action" : à l'infinitif, 12 mots au plus. "why" : une phrase, en tutoyant, pourquoi elle débloque. Aucun accord masculin ou féminin qui se rapporte à ${who}.
${answerIn()}`,
    'Tu es un coach de projets pragmatique : de tout petits pas, tout de suite.',
    {
      type: 'OBJECT',
      properties: { action: { type: 'STRING' }, why: { type: 'STRING' } },
      required: ['action', 'why'],
    },
  );
  const answer = (value ?? {}) as { action?: unknown; why?: unknown };
  const action = typeof answer.action === 'string' ? answer.action.trim() : '';
  if (!action) return null;
  return { action: action.slice(0, 200), why: typeof answer.why === 'string' ? answer.why.trim() : '' };
}
