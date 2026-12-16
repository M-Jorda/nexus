import { isOn } from './index';
import type { AssistantProvider } from '../assistant/kit';
import { eventsAssistant } from '../calendrier/assistant';
import { memoireAssistant } from '../memoire/assistant';
import { notesAssistant } from '../notes/assistant';
import { capAssistant } from '../voies/assistant';
import { mealsAssistant } from '../nutrition/assistant';
import { weightAssistant } from '../health/assistant';
import { sportAssistant } from '../training/assistant';

// Mel, 2026-11-04 — what each feature brings to the assistant
// (src/lib/assistant.ts), in the order the AI reads it. A feature that is off
// is neither read nor offered: in NEXUS Alpha, meals and weigh-ins only.
const ASSISTANT: readonly AssistantProvider[] = [
  eventsAssistant,
  memoireAssistant,
  notesAssistant,
  capAssistant,
  mealsAssistant,
  weightAssistant,
  sportAssistant,
];

export function assistantProviders(): AssistantProvider[] {
  return ASSISTANT.filter((provider) => isOn(provider.feature));
}
