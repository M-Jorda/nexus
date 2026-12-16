import { locale, type Locale } from './index';
import { unit } from './unit';

// Mel, 2026-11-04 — the prompts stay in French (the AI reads them as well in
// any language); what the AI writes for the user must be in the app's
// language.
const NAMES: Record<Locale, string> = { fr: 'français', en: 'anglais', es: 'espagnol' };

// « anglais »: the language in use, named in French for a prompt.
export const aiLanguage = (): string => NAMES[locale()];

const ENGLISH_NAMES: Record<Locale, string> = { fr: 'French', en: 'English', es: 'Spanish' };

// Mel, 2026-11-25 (« des mots en français pas traduits », the app in
// English): an instruction shared with the server that names French more than
// once (« Écris tout en français », « in French ») — every mention in the
// app's language. Nothing changes in French.
export const everyFrenchInAppLanguage = (instruction: string): string =>
  instruction
    .replace(/\b([Ee]n) français\b/g, (_match, en: string) => `${en} ${aiLanguage()}`)
    .replace(/\bin French\b/g, `in ${ENGLISH_NAMES[locale()]}`);

// One line to add to a prompt whose answer is shown to the user.
export const answerIn = (): string => `Écris tout ce que la personne lira en ${aiLanguage()}.`;

// The instructions shared with the server (@nexus/types) name French as the
// language to write in (« En français. », « Tu écris en français, ») until the
// server is translated: on the phone, the language in use takes its place
// (nothing changes in French). Only for instructions where the first « en
// français » is that rule.
// Mel, 2026-11-04 — the person's weight unit with it (nothing in kg).
export const inAppLanguage = (instruction: string): string =>
  (/\b[Ee]n français\b/.test(instruction)
    ? instruction.replace(/\b([Ee]n) français\b/, (_match, en: string) => `${en} ${aiLanguage()}`)
    : `${instruction}\n${answerIn()}`) +
  aiUnits() +
  aiCare();

// Weights stay in kg in the data the AI reads and writes (fields « weightKg »);
// a person counting in pounds says and reads them in lb. Empty in kg.
export const aiUnits = (): string =>
  unit() === 'lb'
    ? "\nUnités : la personne compte en livres (lb). Les poids que tu lis sont en kg ; dans ce qu'elle lira, donne-les en lb (1 kg = 2,2046 lb). Un poids qu'elle dit (en livres, ou sans unité) se met dans un champ en kg converti (1 lb = 0,4536 kg)."
    : '';

// Mel, 2026-11-04 (NEXUS Alpha, guard rails) — the tone of every AI that
// speaks to the person about food, weight, body or mood.
export const aiCare = (): string =>
  "\nTon : bienveillant et encourageant, jamais culpabilisant, moqueur ni moralisateur (un écart n'est pas un échec, c'est la tendance qui compte). Tu n'es pas médecin : pas de diagnostic, de traitement ni de régime extrême ; jamais moins de 1 200 kcal par jour ni plus d'environ 1 % du poids perdu par semaine. Si la personne évoque un trouble alimentaire, une grande détresse, une maladie, une grossesse ou un traitement, invite-la avec douceur à en parler à un professionnel de santé.";
