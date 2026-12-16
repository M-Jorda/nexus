import { promptName } from '@nexus/types';
import { aiJson, aiVisionJson } from '../ai/ai-json';
import { searchWords } from './search-words';
import { livedDayKey } from './format';
import { myFirstName } from './user-name';
import { assistantProviders } from '../features/assistant';
import { L } from '../i18n';
import { aiCare, aiLanguage, aiUnits } from '../i18n/ai-language';
import {
  dayName,
  list,
  STRING,
  text,
  type AssistantFile,
  type AssistantItem,
  type AssistantProvider,
  type AssistantReply,
  type ChatTurn,
  type DoneAction,
  type Op,
} from '../assistant/kit';

export type { AssistantFile, AssistantReply, ChatTurn, DoneAction, PendingActions } from '../assistant/kit';

// Mel, 2026-10-10 — the assistant (a long press on the ⇄ switch): asked in
// plain words, it acts at once — a task or reminder, a note, a meal, a
// session — then shows « Fait — Annuler ». It goes through the phone's own
// repositories, like a hand-made entry: offline-first, synced after.
//
// Mel, 2026-10-12 — « l'assistant n'a pas accès aux notes »: it now reads
// the app from the phone's own base (works without the PC) — the next 14
// days, the open tasks, the notes, people, places, applications, meals and
// weigh-ins its question is about — and can change or delete them too, or
// just answer, citing what it read. Every action keeps « Annuler » (the
// state before is kept); a deletion, or more than 3 changes at once, asks
// « Oui / Non » first.
//
// Mel, 2026-11-04 — cut by feature (« les repas à la voix » in NEXUS Alpha):
// what it reads, creates and changes comes from each feature that is on
// (src/features/assistant.ts); this file only asks the AI and runs the
// actions. It answers in the app's language.

// For the AI (the prompt is in French).
const SCREENS: Record<string, string> = {
  index: 'Regard (accueil)',
  voies: 'Cap (objectifs et projets)',
  sante: 'Santé (poids, repas, énergie)',
  sport: 'Sport (séances de muscu)',
  esprit: 'Notes',
  savoir: 'Savoir (leçons)',
  menu: 'Menu',
};

// Above this many changes at once, the user confirms first.
const CONFIRM_ABOVE = 3;

const fold = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '');

const STOP = new Set(
  'avec dans pour mais plus tout tous toute faire fais fait mets mettre ajoute ajouter quoi quel quelle quels quelles comment est-ce cette notes note moi mon mes ton tes demain hier aujourd'
    .split(' ')
    .map(fold),
);

// The words of a request worth looking for (lib/search-words.ts: 3
// letters and up, short forms spelled out).
function keywords(value: string): string[] {
  return searchWords(value, STOP);
}

// The answer's shape: what every feature that is on can create, and the
// fields of a change of what it read.
function schemaOf(providers: AssistantProvider[]): object {
  const creates = Object.assign({}, ...providers.map((provider) => provider.schema ?? {})) as Record<string, object>;
  const fields = Object.assign({}, ...providers.map((provider) => provider.changeFields ?? {})) as Record<
    string,
    object
  >;
  return {
    type: 'OBJECT',
    properties: {
      reply: STRING,
      // Mel, 2026-10-12: a file joined (a contract, a ticket) — what it says, for its note.
      fileSummary: STRING,
      // Words to look for in the notes before answering (one more look, once).
      needs: { type: 'ARRAY', items: STRING },
      // The refs read to answer (« N2 », « T1 »).
      sources: { type: 'ARRAY', items: STRING },
      ...creates,
      // Something already in the app, by its ref: changed, done, reopened, deleted.
      changes: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            ref: STRING,
            action: { type: 'STRING', enum: ['update', 'done', 'reopen', 'delete'] },
            date: STRING,
            ...fields,
          },
          required: ['ref', 'action'],
        },
      },
    },
    required: ['reply', 'needs', 'sources', ...Object.keys(creates), 'changes'],
  };
}

interface Context {
  refs: Map<string, AssistantItem>;
  text: string;
  // What each feature kept from its look (the notes shown, the catalogue).
  kept: Map<AssistantProvider, unknown>;
}

async function readContext(
  providers: AssistantProvider[],
  request: string,
  extra: string[],
  previous: Context | null,
): Promise<Context> {
  const today = livedDayKey();
  const words = [...keywords(request), ...extra.flatMap(keywords)];
  const refs = new Map<string, AssistantItem>();
  const counters: Record<string, number> = {};
  const ref = (prefix: string, item: AssistantItem) => {
    counters[prefix] = (counters[prefix] ?? 0) + 1;
    const key = `${prefix}${counters[prefix]}`;
    refs.set(key, item);
    return key;
  };
  const reads = await Promise.all(
    providers.map(async (provider) => {
      const read = provider.read
        ? await provider.read({
            today,
            words,
            second: extra.length > 0,
            kept: previous?.kept.get(provider),
            ref,
            refAs: (key, item) => refs.set(key, item),
          })
        : { lines: [] };
      return { provider, ...read };
    }),
  );
  const kept = new Map<AssistantProvider, unknown>();
  for (const read of reads) if (read.kept !== undefined) kept.set(read.provider, read.kept);
  return { refs, text: reads.flatMap((read) => read.lines).join('\n'), kept };
}

async function runAll(ops: Op[]): Promise<DoneAction[]> {
  const done: DoneAction[] = [];
  for (const op of ops) done.push(await op.run());
  return done;
}

function prompt(
  who: string,
  from: string | undefined,
  providers: AssistantProvider[],
  context: Context,
  conversation: string,
  second: boolean,
): string {
  const today = livedDayKey();
  const now = new Date();
  const changes = providers.flatMap((provider) => (provider.changes ? [provider.changes] : []));
  const actions = providers.flatMap((provider) => (provider.actions ? [provider.actions] : []));
  const searches = providers.some((provider) => provider.searches);
  const can = [
    ...providers.flatMap((provider) => provider.creates?.(who) ?? []),
    ...(changes.length > 0
      ? [
          `- changes : changer ce qui EXISTE déjà, par sa ref ci-dessus. action "update" (seulement les champs qui changent, les autres "" ; "null" pour effacer une date ou une heure : ${changes.join(' ; ')}), ${[...actions, '"delete" (n\'importe quelle ref)'].join(', ')}.`,
        ]
      : []),
  ];
  return `Aujourd'hui : ${today} (${dayName(today)}), il est ${now.getHours()} h ${String(now.getMinutes()).padStart(2, '0')}. Avant 5 h du matin, la journée de ${who} n'est pas finie : « aujourd'hui » reste ${today}.
${who} était sur l'écran : ${SCREENS[from ?? ''] ?? 'NEXUS'}.

Ce que contient l'app de ${who} (lu sur son téléphone) :
${context.text || '(rien)'}

Conversation :
${conversation}

Réponds au dernier message de ${who}. Tu peux RÉPONDRE à une question sur ses données (cite dans sources les refs que tu as lues, ex. "M2", "W1") et tu peux AGIR, tout de suite :
${can.join('\n')}
${second || !searches ? 'needs doit rester vide.' : "S'il te manque des notes pour répondre ou agir, mets dans needs les mots à chercher (et rien d'autre ; un sigle comme NIE, RIB ou TVA, ou les mots du document) : tu les recevras une fois. Ne dis jamais que tu n'as pas l'information sans avoir cherché ainsi."}
Une suppression, ou plus de ${CONFIRM_ABOVE} actions d'un coup, sera montrée à ${who} qui dira Oui ou Non avant qu'elle soit faite : dans ce cas, reply dit ce que tu proposes de faire, pas que c'est fait.
N'agis que si ${who} le demande clairement ; dans le doute, ou s'il manque une information indispensable, demande dans reply et laisse les listes vides. Ne refais pas une action déjà faite plus haut dans la conversation. Ne supprime que ce qui est demandé.
reply : une à trois phrases en tutoyant, qui disent ce que tu as fait, ta réponse ou ta question. Aucun accord masculin ou féminin qui se rapporte à ${who}.
Langue : écris en ${aiLanguage()} tout ce que ${who} lira (reply, fileSummary, titres, notes, aliments, noms de séance).${aiUnits()}${aiCare()}`;
}

// Mel, 2026-10-12 — « partager des fichiers, genre contrats, billets… que
// ces fichiers soient lus et alimentent l'application »: a PDF or a photo
// joined to the request, read by Claude through the PC (else Gemini from
// the phone); what it gives becomes actions, and the file a note « Pour
// NEXUS » that sums it up (the file itself kept on the phone), when Notes
// is on.
const FILE_INSTRUCTIONS = (name: string) => `
Un fichier est joint (« ${name} ») : lis-le d'abord. Fais ce que demande le dernier message ; s'il ne demande rien de précis, propose ce que le fichier rend utile (un billet → l'événement du voyage, avec l'heure ; un contrat ou une facture → une tâche à son échéance ; une ordonnance, un rendez-vous → l'événement ; un repas photographié → ses aliments), parmi ce que tu peux faire ci-dessus. fileSummary : ce qu'il faut en retenir en 2 à 6 lignes (type de document, dates, heures, lieux, montants, références, noms), sans rien inventer.`;

export async function askAssistant(
  history: ChatTurn[],
  from: string | undefined,
  file: AssistantFile | null = null,
): Promise<AssistantReply> {
  const providers = assistantProviders();
  // A file a feature reads by itself first (a scale's screen → Poids).
  if (file) {
    for (const provider of providers) {
      const taken = provider.takeFile ? await provider.takeFile(file).catch(() => null) : null;
      if (taken) return taken;
    }
  }
  const who = promptName(await myFirstName());
  const today = livedDayKey();
  const request = [...history].reverse().find((turn) => turn.role === 'me')?.text ?? '';
  const conversation = history
    .slice(-12)
    .map((turn) => `${turn.role === 'me' ? who : 'Assistant'} : ${turn.text}`)
    .join('\n');
  const system = `Tu es l'assistant de NEXUS, l'app personnelle de ${who} : bref, concret, chaleureux. Tu connais ses données et tu agis dans l'app quand on te le demande.`;
  const schema = schemaOf(providers);

  let context = await readContext(providers, request, [], null);
  const ask = (second: boolean) => {
    const body = prompt(who, from, providers, context, conversation, second);
    return file
      ? aiVisionJson(body + FILE_INSTRUCTIONS(file.name), system, schema, {
          base64: file.base64,
          mimeType: file.mimeType,
        })
      : aiJson(body, system, schema);
  };
  let { value, by } = await ask(false);
  let answer = (value ?? {}) as Record<string, unknown>;
  // One more look, once, when it asked for notes about some words.
  const needs = (Array.isArray(answer.needs) ? answer.needs : []).map((word) => text(word, 60)).filter(Boolean);
  if (needs.length > 0 && providers.some((provider) => provider.searches)) {
    context = await readContext(providers, request, needs, context);
    ({ value, by } = await ask(true));
    answer = (value ?? {}) as Record<string, unknown>;
  }

  let skipped = 0;
  const skip = () => {
    skipped += 1;
  };
  // The file's own note, by the feature that keeps it (Notes).
  const keeper = file ? providers.find((provider) => provider.keepFile) : undefined;
  const fileOp = file && keeper?.keepFile ? keeper.keepFile(file, text(answer.fileSummary, 3_000)) : null;
  const ops: Op[] = [
    ...(fileOp ? [fileOp] : []),
    ...providers.flatMap(
      (provider) => provider.build?.(answer, { today, kept: context.kept.get(provider), skip }) ?? [],
    ),
  ];

  // What exists already, by its ref; the same ref changed once.
  const touched = new Set<string>();
  for (const change of list(answer.changes)) {
    const key = text(change.ref, 10).toUpperCase();
    const item = context.refs.get(key);
    const op = item && !touched.has(key) ? item.change(change) : null;
    if (!op) {
      skip();
      continue;
    }
    touched.add(key);
    ops.push(op);
  }

  const sources = [
    ...new Set(
      (Array.isArray(answer.sources) ? answer.sources : [])
        .map((key) => context.refs.get(text(key, 10).toUpperCase()))
        .filter((item): item is AssistantItem => !!item)
        .map((item) => item.label),
    ),
  ].slice(0, 8);

  // The file's own note doesn't count among the changes to confirm.
  const confirm = ops.some((op) => op.destructive) || ops.length - (fileOp ? 1 : 0) > CONFIRM_ABOVE;
  const done = confirm ? [] : await runAll(ops);
  const pending = confirm ? { labels: ops.map((op) => op.label), confirm: () => runAll(ops) } : null;
  const texts = L().assistant;
  const reply =
    text(answer.reply, 1_500) || (pending ? texts.confirm : done.length > 0 ? texts.done : texts.notUnderstood);
  return { reply, done, pending, sources, skipped, by };
}
